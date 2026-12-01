<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

#[Fillable(['name', 'email', 'password'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    public function markEmailAsVerified(): bool
    {
        $verifiedAt = $this->freshTimestamp();
        $verified = static::query()->whereKey($this->getKey())
            ->where('email', $this->email)->whereNull('email_verified_at')
            ->update(['email_verified_at' => $verifiedAt]) === 1;

        if ($verified) {
            $this->email_verified_at = $verifiedAt;
            $this->syncOriginalAttribute('email_verified_at');
        }

        return $verified;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }
}
