<?php

namespace Modules\Projects\Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Inertia\Inertia;
use Inertia\Testing\AssertableInertia;
use Modules\Projects\Enums\ProjectStatus;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectCollaborator;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class ProjectControllerTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->withoutVite();
    }

    /** @param array{project?: int} $parameters */
    #[TestWith(['GET', 'projects.index', []])]
    #[TestWith(['POST', 'projects.store', []])]
    #[TestWith(['GET', 'projects.show', ['project' => 1]])]
    #[TestWith(['PATCH', 'projects.update', ['project' => 1]])]
    #[TestWith(['DELETE', 'projects.destroy', ['project' => 1]])]
    public function test_project_routes_redirect_guests_to_login(string $method, string $routeName, array $parameters): void
    {
        $this->call($method, route($routeName, $parameters))->assertRedirectToRoute('login');
    }

    #[TestWith(['editor'])]
    #[TestWith(['projects.index'])]
    public function test_editor_home_shows_owned_and_shared_project_ids_and_names(string $routeName): void
    {
        $member = User::factory()->create();
        $owned = Project::factory()->for($member, 'owner')->create();
        $shared = Project::factory()->create();
        ProjectCollaborator::factory()->for($owned)->create(['email' => $member->email]);
        ProjectCollaborator::factory()->for($shared)->create(['email' => $member->email]);
        ProjectCollaborator::factory()->create();

        $this->actingAs($member)->get(route($routeName))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Editor')
                ->where('projects', [['id' => $owned->id, 'name' => $owned->name]])
                ->where('sharedProjects', [['id' => $shared->id, 'name' => $shared->name]])
                ->where('activeProject', null));
    }

    public function test_the_index_shows_an_empty_list_to_a_member_without_projects(): void
    {
        $member = User::factory()->create();

        $this->actingAs($member)->get(route('projects.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Editor')
                ->where('projects', [])
                ->where('sharedProjects', []));
    }

    #[TestWith([true])]
    #[TestWith([false])]
    public function test_a_project_workspace_opens_for_its_owner_or_collaborator(bool $isOwner): void
    {
        $owner = User::factory()->create();
        $collaborator = User::factory()->create();
        $project = Project::factory()->for($owner, 'owner')->create();
        ProjectCollaborator::factory()->for($project)->create(['email' => $collaborator->email]);
        $projectSummary = ['id' => $project->id, 'name' => $project->name];

        $this->actingAs($isOwner ? $owner : $collaborator)->get(route('projects.show', $project))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Editor')
                ->where('activeProject', $projectSummary)
                ->where('projects', $isOwner ? [$projectSummary] : [])
                ->where('sharedProjects', $isOwner ? [] : [$projectSummary]));
    }

    public function test_a_membership_for_another_project_does_not_grant_workspace_access(): void
    {
        $member = User::factory()->create();
        $project = Project::factory()->create();
        ProjectCollaborator::factory()->for($project)->create();
        ProjectCollaborator::factory()->create(['email' => $member->email]);

        $this->actingAs($member)->get(route('projects.show', $project))->assertForbidden();
    }

    #[TestWith([403])]
    #[TestWith([404])]
    public function test_workspace_errors_offer_recovery_without_exposing_project_data(int $status): void
    {
        $member = User::factory()->create();
        $restrictedProject = Project::factory()->create();
        $url = route('projects.show', ['project' => $status === 403 ? $restrictedProject->id : $restrictedProject->id + 1000]);

        $this->actingAs($member)->post(route('projects.store'), ['name' => 'New workspace'])
            ->assertRedirectToRoute('projects.index');

        $this->get($url)
            ->assertStatus($status)
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('ProjectWorkspaceError')
                ->where('status', $status)
                ->where('editorUrl', '/editor')
                ->missing('activeProject')
                ->missing('projects')
                ->missing('sharedProjects')
                ->missingFlash('createdProjectId')
                ->etc());

        $this->post(route('projects.store'), ['name' => 'Another workspace'])
            ->assertRedirectToRoute('projects.index');

        $this->get($url, ['X-Inertia' => 'true', 'X-Inertia-Version' => Inertia::getVersion()])
            ->assertStatus($status)
            ->assertHeader('X-Inertia', 'true')
            ->assertJsonPath('component', 'ProjectWorkspaceError')
            ->assertJsonPath('props.status', $status)
            ->assertJsonPath('props.editorUrl', '/editor')
            ->assertJsonMissingPath('flash.createdProjectId')
            ->assertJsonMissingPath('props.activeProject')
            ->assertJsonMissingPath('props.projects')
            ->assertJsonMissingPath('props.sharedProjects');
    }

    public function test_creation_trims_the_name_and_uses_server_owned_defaults(): void
    {
        $owner = User::factory()->create();
        $otherUser = User::factory()->create();
        $name = str_repeat('é', 255);

        $this->actingAs($owner)->post(route('projects.store'), [
            'id' => 999,
            'name' => "  {$name}\t",
            'owner_id' => $otherUser->id,
            'status' => ProjectStatus::Archived->value,
            'description' => 'Overridden description',
            'canvas_json_path' => 'overridden.json',
        ])->assertRedirectToRoute('projects.index');

        $project = Project::sole();
        $this->assertNotSame(999, $project->id);
        $this->assertSame($owner->id, $project->owner_id);
        $this->assertSame($name, $project->name);
        $this->assertSame(ProjectStatus::Draft, $project->status);
        $this->assertNull($project->description);
        $this->assertNull($project->canvas_json_path);
        $this->get(route('projects.index'), ['X-Inertia' => 'true', 'X-Inertia-Version' => Inertia::getVersion()])
            ->assertOk()
            ->assertJsonPath('props.projects', [['id' => $project->id, 'name' => $name]])
            ->assertJsonPath('flash.createdProjectId', $project->id);
    }

    public function test_creation_uses_the_default_name_when_omitted(): void
    {
        $owner = User::factory()->create();

        $this->actingAs($owner)->post(route('projects.store'))
            ->assertRedirectToRoute('projects.index');

        $this->assertDatabaseHas(Project::class, [
            'owner_id' => $owner->id,
            'name' => 'Untitled Project',
            'status' => ProjectStatus::Draft->value,
        ]);
    }

    public function test_the_owner_can_rename_a_project_and_see_the_new_name_in_the_index(): void
    {
        $owner = User::factory()->create();
        $otherUser = User::factory()->create();
        $project = Project::factory()->for($owner, 'owner')->create([
            'status' => ProjectStatus::Archived,
            'description' => 'Architecture notes',
            'canvas_json_path' => 'canvas/original.json',
        ])->refresh();
        $this->travel(1)->minute();

        $this->actingAs($owner)->patch(route('projects.update', $project), [
            'id' => 999,
            'name' => '  Renamed project  ',
            'owner_id' => $otherUser->id,
            'status' => ProjectStatus::Draft->value,
            'description' => 'Overridden description',
            'canvas_json_path' => 'overridden.json',
        ], ['X-Inertia' => 'true'])->assertRedirectToRoute('projects.index')->assertStatus(303);

        $this->assertSame(
            array_replace($project->getAttributes(), ['name' => 'Renamed project']),
            $project->fresh()->getAttributes(),
        );
        $this->assertProjectIndex([['id' => $project->id, 'name' => 'Renamed project']]);
    }

    public function test_the_owner_can_delete_a_project_and_its_memberships(): void
    {
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'owner')->create();
        $membership = ProjectCollaborator::factory()->for($project)->create();

        $this->actingAs($owner)->delete(route('projects.destroy', $project), [], ['X-Inertia' => 'true'])
            ->assertRedirectToRoute('projects.index')->assertStatus(303);

        $this->assertModelMissing($project);
        $this->assertModelMissing($membership);
        $this->assertProjectIndex([]);
    }

    #[TestWith(['PATCH', 'projects.update', true])]
    #[TestWith(['DELETE', 'projects.destroy', true])]
    #[TestWith(['PATCH', 'projects.update', false])]
    #[TestWith(['DELETE', 'projects.destroy', false])]
    public function test_non_owners_cannot_change_or_delete_a_project(string $method, string $routeName, bool $isCollaborator): void
    {
        $collaborator = User::factory()->create();
        $membership = ProjectCollaborator::factory()->create(['email' => $collaborator->email]);
        $project = $membership->project;
        $member = $isCollaborator ? $collaborator : User::factory()->create();

        $this->actingAs($member)->call($method, route($routeName, $project), ['name' => 'Unauthorized rename'])
            ->assertForbidden();

        $this->assertDatabaseHas(Project::class, ['id' => $project->id, 'name' => $project->name]);
        $this->assertModelExists($membership);
    }

    #[DataProvider('invalidNames')]
    public function test_creation_rejects_invalid_names(mixed $name, string $error): void
    {
        $owner = User::factory()->create();

        $this->actingAs($owner)->fromRoute('editor')->post(route('projects.store'), ['name' => $name])
            ->assertRedirectToRoute('editor')->assertSessionHasErrors(['name' => $error]);

        $this->assertDatabaseEmpty(Project::class);
    }

    #[DataProvider('invalidNames')]
    public function test_renaming_rejects_invalid_names(mixed $name, string $error): void
    {
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'owner')->create();

        $this->actingAs($owner)->fromRoute('editor')->patch(route('projects.update', $project), ['name' => $name])
            ->assertRedirectToRoute('editor')->assertSessionHasErrors(['name' => $error]);

        $this->assertDatabaseHas(Project::class, ['id' => $project->id, 'name' => $project->name]);
    }

    /** @return array<string, array{mixed, string}> */
    public static function invalidNames(): array
    {
        return [
            'whitespace only' => [" \t ", 'The name field is required.'],
            'null' => [null, 'The name field is required.'],
            'number' => [42, 'The name field must be a string.'],
            'array' => [['Project'], 'The name field must be a string.'],
            'longer than 255 characters' => [str_repeat('é', 256), 'The name field must not be greater than 255 characters.'],
        ];
    }

    public function test_renaming_requires_the_name_to_be_present(): void
    {
        $owner = User::factory()->create();
        $project = Project::factory()->for($owner, 'owner')->create();

        $this->actingAs($owner)->fromRoute('editor')->patch(route('projects.update', $project))
            ->assertRedirectToRoute('editor')->assertSessionHasErrors(['name' => 'The name field is required.']);

        $this->assertDatabaseHas(Project::class, ['id' => $project->id, 'name' => $project->name]);
    }

    #[TestWith(['PATCH', 'projects.update', '999'])]
    #[TestWith(['DELETE', 'projects.destroy', '999'])]
    #[TestWith(['GET', 'projects.show', '999'])]
    #[TestWith(['PATCH', 'projects.update', 'invalid-id'])]
    #[TestWith(['PATCH', 'projects.update', '9223372036854775808'])]
    public function test_project_routes_return_not_found_for_an_unknown_id(string $method, string $routeName, string $projectId): void
    {
        $member = User::factory()->create();

        $this->actingAs($member)->call($method, route($routeName, ['project' => $projectId]))->assertNotFound();
    }

    /** @param list<array{id: int, name: string}> $projects */
    private function assertProjectIndex(array $projects): void
    {
        $this->get(route('projects.index'), ['X-Inertia' => 'true', 'X-Inertia-Version' => Inertia::getVersion()])
            ->assertOk()
            ->assertJsonPath('props.projects', $projects);
    }
}
