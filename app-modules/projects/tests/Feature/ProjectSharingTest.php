<?php

namespace Modules\Projects\Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Inertia\Testing\AssertableInertia;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectCollaborator;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class ProjectSharingTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->withoutVite();
    }

    public function test_owner_can_invite_a_member_and_the_member_can_view_sharing(): void
    {
        $project = Project::factory()->create();
        $member = User::factory()->create();
        $url = route('projects.collaborators.index', $project);

        $this->actingAs($project->owner)->getJson($url)
            ->assertOk()
            ->assertExactJson(['canManage' => true, 'shareUrl' => route('projects.show', $project), 'collaborators' => []]);

        $this->postJson($url, ['email' => '  '.strtoupper($member->email).'  '])
            ->assertCreated()
            ->assertJsonPath('collaborators.0.email', $member->email)
            ->assertJsonPath('collaborators.0.name', $member->name);

        $this->actingAs($member)->get(route('projects.show', $project))->assertOk();
        $this->getJson($url)->assertOk()->assertExactJson([
            'canManage' => false,
            'shareUrl' => null,
            'collaborators' => [['email' => $member->email, 'name' => $member->name, 'removeUrl' => null]],
        ]);

        $membership = $project->collaborators()->sole();
        $this->postJson($url, ['email' => fake()->safeEmail()])->assertForbidden();
        $this->deleteJson(route('projects.collaborators.destroy', [$project, $membership]))->assertForbidden();
    }

    #[TestWith(['GET', 'projects.collaborators.index'])]
    #[TestWith(['POST', 'projects.collaborators.store'])]
    #[TestWith(['DELETE', 'projects.collaborators.destroy'])]
    public function test_sharing_requires_a_session_and_project_access(string $method, string $routeName): void
    {
        $membership = ProjectCollaborator::factory()->create();
        $url = route($routeName, $method === 'DELETE' ? [$membership->project, $membership] : [$membership->project]);

        $this->json($method, $url)->assertUnauthorized();
        $this->actingAs(User::factory()->create())->json($method, $url)->assertForbidden();
    }

    public function test_invalid_owner_and_duplicate_invitations_are_rejected(): void
    {
        $project = Project::factory()->create();
        $email = fake()->safeEmail();
        $url = route('projects.collaborators.store', $project);

        $this->actingAs($project->owner)->postJson($url, ['email' => 'invalid'])->assertJsonValidationErrors('email');
        $this->postJson($url, ['email' => strtoupper($project->owner->email)])->assertJsonValidationErrors('email');
        $this->postJson($url, ['email' => $email])->assertCreated()->assertJsonPath('collaborators.0.name', null);
        $this->postJson($url, ['email' => strtoupper($email)])->assertJsonValidationErrors('email');

        $this->assertSame([$email], $project->collaborators()->pluck('email')->all());
    }

    public function test_removal_is_scoped_to_the_project_and_revokes_workspace_access(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        [$first, $second] = Project::factory()->for($owner, 'owner')->count(2)->create()->all();

        $this->actingAs($owner)->postJson(route('projects.collaborators.store', $first), ['email' => $member->email])->assertCreated();
        $this->postJson(route('projects.collaborators.store', $second), ['email' => $member->email])->assertCreated();
        $membership = $first->collaborators()->sole();

        $this->deleteJson(route('projects.collaborators.destroy', [$second, $membership]))->assertNotFound();
        $this->deleteJson(route('projects.collaborators.destroy', [$first, $membership]))->assertOk()->assertJsonPath('collaborators', []);

        $this->actingAs($member)->get(route('projects.show', $first))
            ->assertForbidden()->assertInertia(fn (AssertableInertia $page) => $page->component('ProjectWorkspaceError'));
        $this->get(route('projects.show', $second))->assertOk();
        $this->get(route('editor'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('sharedProjects', [$second->only('id', 'name')]));
    }

    public function test_an_invited_email_must_be_verified_before_it_grants_access(): void
    {
        Notification::fake();

        $member = User::factory()->unverified()->create();
        $project = Project::factory()->create();
        $owned = Project::factory()->for($member, 'owner')->create();
        ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);

        $this->actingAs($member)->get(route('projects.show', $owned))->assertOk();
        $this->get(route('editor'))->assertInertia(fn (AssertableInertia $page) => $page->where('sharedProjects', []));
        $this->get(route('projects.show', $project))->assertForbidden()
            ->assertInertia(fn (AssertableInertia $page) => $page->where('verificationUrl', route('verification.notice', absolute: false)));
        $this->getJson(route('projects.collaborators.index', $project))->assertForbidden();
        $this->postJson(route('projects.room-token', $project))->assertForbidden();

        $this->get(route('verification.notice'))->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->component('auth/VerifyEmail')->where('email', $member->email));
        $this->post(route('verification.send'))->assertSessionHas('status', 'verification-link-sent');
        $verification = Notification::sent($member, VerifyEmail::class)->sole();
        $this->get($verification->toMail($member)->actionUrl)->assertRedirect();
        $this->assertTrue($member->refresh()->hasVerifiedEmail());
        $this->get(route('projects.show', $project))->assertOk();
        $this->get(route('editor'))->assertInertia(fn (AssertableInertia $page) => $page->where('sharedProjects', [$project->only('id', 'name')]));
    }

    public function test_a_verification_link_for_a_prior_address_cannot_verify_a_new_address(): void
    {
        $member = User::factory()->unverified()->create();
        $oldEmailMember = User::findOrFail($member->id);
        $oldUrl = URL::temporarySignedRoute('verification.verify', now()->addMinutes(10), [
            'id' => $member->id,
            'hash' => sha1($member->email),
        ]);
        $member->update(['email' => fake()->safeEmail()]);

        $this->actingAs($member)->get($oldUrl)->assertForbidden();
        $this->assertFalse($oldEmailMember->markEmailAsVerified());
        $this->assertFalse($member->refresh()->hasVerifiedEmail());
    }
}
