<?php

namespace Tests\Feature;

// use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    /**
     * A basic test example.
     */
    public function test_the_application_returns_a_successful_response(): void
    {
        $response = $this->get('/');

        $response->assertStatus(200);
    }

    public function test_the_admin_shell_maps_legacy_chunk_imports_to_the_entry_module(): void
    {
        $html = $this->get('/admin/members')->assertOk()->getContent();
        $this->assertSame(1, preg_match('~<script type="module" crossorigin src="([^"]+)"~', $html, $entry));
        $this->assertSame(1, preg_match('~<script type="importmap">([^<]+)</script>~', $html, $map));
        $imports = json_decode($map[1], true, flags: JSON_THROW_ON_ERROR)['imports'];
        $this->assertSame([$entry[1]], array_values(array_unique($imports)));
        $this->assertSame($entry[1], $imports['/assets/index-ixoya-no-otp-20261125.js?v=20261211-chat-exact'] ?? null);
        $this->assertStringNotContainsString('policy-navigation.js', $html);
    }
}
