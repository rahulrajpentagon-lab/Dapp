<?php

namespace Tests\Feature;

use App\Models\AdminAccount;
use App\Models\Report;
use App\Models\User;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminAccountsTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_the_super_admin_can_grant_admin_access(): void
    {
        $owner = 'rahulraj.pentagon@gmail.com';
        config(['app.admin_email' => $owner, 'app.admin_key' => 'legacy-test-key']);

        $this->postJson('/api/admin/accounts', ['email' => 'staff@example.test'])->assertUnauthorized();
        $this->postJson('/api/admin/accounts', ['email' => 'staff@example.test'], [
            'X-Admin-Key' => 'legacy-test-key',
        ])->assertForbidden();
        $this->postJson('/api/admin/login', ['email' => 'staff@example.test', 'password' => 'test-admin-password'])->assertUnauthorized();
        $this->postJson('/api/admin/verify', ['email' => $owner, 'code' => '123456'])->assertNotFound();

        $superAdmin = $this->signIn($owner, true);
        $credentials = ['password' => 'initial-test-password'];
        $this->postJson('/api/admin/accounts', ['email' => 'Staff@Example.test'], $superAdmin)
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson('/api/admin/accounts', ['email' => 'Staff@Example.test'] + $credentials, $superAdmin)
            ->assertCreated()->assertJsonPath('email', 'staff@example.test');
        $this->postJson('/api/admin/accounts', ['email' => 'second@example.test'] + $credentials, $superAdmin)->assertCreated();
        $this->postJson('/api/admin/accounts', ['email' => 'staff@example.test'] + $credentials, $superAdmin)->assertUnprocessable();
        $this->postJson('/api/admin/accounts', ['email' => $owner] + $credentials, $superAdmin)->assertUnprocessable();
        $this->getJson('/api/admin/accounts', $superAdmin)
            ->assertExactJson(['accounts' => ['second@example.test', 'staff@example.test']]);

        $staff = ['X-Admin-Key' => $this->postJson('/api/admin/login', [
            'email' => 'staff@example.test', 'password' => 'initial-test-password',
        ])->assertOk()->assertJsonPath('admin.isSuperAdmin', false)->json('token')];
        $this->assertNotSame('initial-test-password', AdminAccount::where('email', 'staff@example.test')->firstOrFail()->password);
        $this->assertNotSame($superAdmin, $staff);
        $this->getJson('/api/admin/me', $staff)->assertOk()
            ->assertJsonPath('admin.email', 'staff@example.test')->assertJsonPath('admin.isSuperAdmin', false);
        $this->getJson('/api/admin/users', $staff)->assertOk();
        $this->getJson('/api/admin/accounts', $staff)->assertForbidden();
        $this->getJson('/api/admin/reports', $staff)->assertForbidden();
        $this->postJson('/api/admin/accounts', ['email' => 'third@example.test'], $staff)->assertForbidden();
        $this->deleteJson('/api/admin/session', [], $staff)->assertNoContent();
        $this->getJson('/api/admin/me', $staff)->assertUnauthorized();
        $this->getJson('/api/admin/me', $superAdmin)->assertOk()->assertJsonPath('admin.isSuperAdmin', true);

        $pair = ['reporter_id' => User::factory()->create()->id, 'reported_user_id' => User::factory()->create()->id];
        $general = Report::create($pair + ['reason' => 'spam']);
        Report::create($pair + ['reason' => 'suspected_underage', 'priority' => 'urgent']);
        $this->getJson('/api/admin/reports?perPage=10', $superAdmin)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $general->id);
    }

    public function test_super_admin_can_change_an_existing_admins_email_and_password(): void
    {
        config(['app.admin_email' => 'owner@example.test', 'app.admin_key' => 'test-admin-key']);
        $owner = $this->signIn('owner@example.test', true);
        $this->postJson('/api/admin/accounts', [
            'email' => 'staff@example.test', 'password' => 'old-admin-password',
        ], $owner)->assertCreated();
        $oldSession = ['X-Admin-Key' => $this->postJson('/api/admin/login', [
            'email' => 'staff@example.test', 'password' => 'old-admin-password',
        ])->assertOk()->json('token')];

        $change = ['currentEmail' => 'staff@example.test', 'email' => 'updated@example.test'];
        $this->patchJson('/api/admin/accounts', $change, $oldSession)->assertForbidden();
        $this->patchJson('/api/admin/accounts', $change, $owner)->assertOk();
        $this->getJson('/api/admin/me', $oldSession)->assertUnauthorized();

        $session = ['X-Admin-Key' => $this->postJson('/api/admin/login', [
            'email' => 'updated@example.test', 'password' => 'old-admin-password',
        ])->assertOk()->json('token')];
        $this->patchJson('/api/admin/accounts', [
            'currentEmail' => 'updated@example.test', 'email' => 'updated@example.test',
            'password' => 'new-admin-password',
        ], $owner)->assertOk();
        $this->getJson('/api/admin/me', $session)->assertUnauthorized();
        $this->postJson('/api/admin/login', ['email' => 'updated@example.test', 'password' => 'new-admin-password'])
            ->assertOk()->assertJsonPath('admin.email', 'updated@example.test');
    }

    public function test_password_reset_links_are_single_use_and_revoke_existing_sessions(): void
    {
        config(['app.admin_email' => 'owner@example.test', 'app.admin_key' => 'test-admin-key']);
        $this->postJson('/api/admin/password/forgot', ['email' => 'other@example.test'])->assertOk();
        $this->assertDatabaseMissing('admin_password_reset_tokens', ['email' => 'other@example.test']);
        $session = $this->signIn('owner@example.test', true);
        $account = AdminAccount::where('email', 'owner@example.test')->firstOrFail();
        $token = Password::broker('admins')->createToken($account);
        $data = [
            'email' => $account->email, 'token' => $token,
            'password' => 'changed-password', 'password_confirmation' => 'changed-password',
        ];
        $this->postJson('/api/admin/password/reset', $data)->assertOk();
        $this->postJson('/api/admin/password/reset', $data)->assertUnprocessable();
        $this->getJson('/api/admin/me', $session)->assertUnauthorized();
        $this->postJson('/api/admin/login', ['email' => $account->email, 'password' => 'test-admin-password'])
            ->assertUnauthorized();
        $this->postJson('/api/admin/login', ['email' => $account->email, 'password' => 'changed-password'])
            ->assertOk()->assertJsonPath('admin.isSuperAdmin', true);
    }

    private function signIn(string $email, bool $superAdmin): array
    {
        $this->postJson('/api/admin/password/forgot', ['email' => $email])->assertOk();
        $message = Mail::mailer()->getSymfonyTransport()->messages()->last()->getOriginalMessage();
        $this->assertSame($email, $message->getTo()[0]->getAddress());
        $body = $message->getTextBody();
        $this->assertStringContainsString('/admin/reset-password#', $body);
        parse_str(substr($body, strpos($body, '#') + 1), $link);
        $this->assertSame($email, $link['email']);
        $token = $link['token'];
        $this->postJson('/api/admin/password/reset', [
            'email' => $email, 'token' => $token,
            'password' => 'test-admin-password', 'password_confirmation' => 'test-admin-password',
        ])->assertOk();
        $response = $this->postJson('/api/admin/login', ['email' => $email, 'password' => 'test-admin-password'])
            ->assertOk()->assertJsonPath('admin.isSuperAdmin', $superAdmin);
        $token = $response->json('token');
        $this->assertNotSame('legacy-test-key', $token);
        if ($superAdmin) {
            $this->getJson('/api/admin/child-safety', [
                'X-Admin-Key' => $token,
                'X-Child-Safety-Session' => $response->json('childSafetySession'),
            ])->assertOk();
        } else {
            $response->assertJsonPath('childSafetySession', null);
        }

        return ['X-Admin-Key' => $token];
    }
}
