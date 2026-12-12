<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;

class SpaController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $index = resource_path('spa/index.html');
        if (! is_file($index)) {
            return response('Ixoya frontend is not built yet.', 503);
        }

        // Routing includes index.php when explicitly present in the URL;
        // static assets must always use the directory containing index.php.
        $routeBase = rtrim($request->getBaseUrl(), '/');
        $assetBase = rtrim($request->getBasePath(), '/');
        $html = file_get_contents($index);
        $html = preg_replace_callback('~\b(src|href)="(/(?!/)[^"]*)"~',
            static function ($match) use ($routeBase, $assetBase) {
                $static = preg_match('~^/(?:assets/|css/|js/|favicon|apple-touch-icon)~', $match[2]);

                return $match[1].'="'.($static ? $assetBase : $routeBase).$match[2].'"';
            }, $html);
        $flags = JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES;
        $config = '<script>window.__IXOYA_BASE_PATH__='.json_encode($routeBase, $flags)
            .';window.__IXOYA_ASSET_BASE__='.json_encode($assetBase, $flags).';</script>';

        // One-time recovery when a stale/deploy-raced JS chunk fails to load.
        $config .= <<<'HTML'
<script>
(function () {
  var key = 'ixoya_chunk_reload_v1';
  function reloadOnce() {
    try {
      var last = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - last < 60000) return;
      sessionStorage.setItem(key, String(Date.now()));
      location.reload();
    } catch (e) {}
  }
  window.addEventListener('vite:preloadError', function (event) {
    try { event.preventDefault(); } catch (e) {}
    reloadOnce();
  });
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    var message = String((reason && (reason.message || reason)) || '');
    if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message)) {
      reloadOnce();
    }
  });
})();
</script>
HTML;

        // Lazy chunks must reuse the same module instance as the SPA entry.
        if (preg_match('~<script type="module" crossorigin src="([^"]+)"~', $html, $entry)) {
            $entrySrc = $entry[1];
            $entryPath = strtok($entrySrc, '?') ?: $entrySrc;
            $entryFile = basename(strtok($entryPath, '?'));
            $imports = [];
            $entryVersion = null;
            if (str_contains($entrySrc, '?v=')) {
                $entryVersion = substr($entrySrc, strpos($entrySrc, '?v=') + 3);
            }

            $versions = [
                '20261129-admin-refresh',
                '20261129-admin-refreshfix',
                '20261209-chat-controls',
                '20261209-chat-controlsfix',
                '20261210-earnings-payouts',
                '20261210-admin-stable',
                '20261210-brief-features',
                '20261210-referral-admin',
                '20261211-chat-admin-fix',
                '20261211-bank-admin',
                '20261211-image-share-fix',
                '20261211-fast-chat-discover',
                '20261211-popups',
                '20261211-ui-opt',
                '20261211-chat-exact',
                '20261211-admin-boot',
                '20261211-admin-nodisc',
                '20261212-bank-ref',
                'discovery-defaults',
                'admin-shot-norzp-20261209',
                'admin-dense-20261209',
                'admin-live-20261209b',
                'admin-fix-blank-20261209',
                'admin-rootwipe-20261209',
                'admin-no-expense-form-20261209',
                'combined-20261210',
                'tab-groups',
            ];

            $assetsDir = public_path('assets');
            if (is_dir($assetsDir)) {
                // A new entry version or assets directory generation invalidates the scan.
                $cacheKey = 'spa-chunk-versions:'.hash('sha256', $entrySrc.'|'.filemtime($assetsDir).'|'.filemtime($index));
                $discovered = Cache::remember($cacheKey, 60, static function () use ($assetsDir, $entryFile): array {
                    $found = [];
                    foreach (File::files($assetsDir) as $file) {
                        if ($file->getExtension() !== 'js') {
                            continue;
                        }
                        $contents = @file_get_contents($file->getPathname(), false, null, 0, 200000);
                        if (! is_string($contents) || $contents === '') {
                            continue;
                        }
                        if (preg_match_all('~'.preg_quote($entryFile, '~').'\?v=([^"\'\s`]+)~', $contents, $matches)) {
                            foreach ($matches[1] as $version) {
                                $version = trim((string) $version);
                                if ($version !== '') {
                                    $found[$version] = true;
                                }
                            }
                        }
                    }

                    return array_keys($found);
                });
                $versions = [...$versions, ...$discovered];
            }

            $versions = array_values(array_unique($versions));
            foreach ($versions as $version) {
                if ($entryVersion !== null && $version === $entryVersion) {
                    continue;
                }
                $imports[$entryPath.'?v='.$version] = $entrySrc;
            }

            // Also map the bare entry path so unversioned imports share one instance.
            if ($entryVersion !== null) {
                $imports[$entryPath] = $entrySrc;
            }

            // Chromium does not remap relative chunk imports via path-absolute
            // "imports" keys alone; scoped relative keys keep one entry instance.
            $assetScope = preg_replace('~/[^/]+$~', '/', $entryPath) ?: '/assets/';
            $scoped = [];
            foreach (array_keys($imports) as $from) {
                $query = str_contains($from, '?') ? '?'.explode('?', $from, 2)[1] : '';
                $scoped['./'.$entryFile.$query] = $entrySrc;
            }

            $config .= '<script type="importmap">'.json_encode([
                'imports' => $imports,
                'scopes' => [
                    $assetScope => $scoped,
                ],
            ], $flags).'</script>';
        }
        $html = str_replace('<head>', '<head>'.$config, $html);

        return response($html)->header('Cache-Control', 'no-cache, private');
    }
}
