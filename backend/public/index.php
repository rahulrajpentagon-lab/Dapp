<?php

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

// Some shared hosts expose Laravel's physical public/ folder in URLs. Keep
// the admin entry point canonical even when the host rewrite rules do not run.
$requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
if ($requestPath === '/public/admin' || str_starts_with($requestPath, '/public/admin/')) {
    $target = substr($requestPath, strlen('/public'));
    $query = (string) ($_SERVER['QUERY_STRING'] ?? '');
    header('Location: '.$target.($query !== '' ? '?'.$query : ''), true, 301);
    exit;
}

// Determine if the application is in maintenance mode...
if (file_exists($maintenance = __DIR__.'/../storage/framework/maintenance.php')) {
    require $maintenance;
}

// Register the Composer autoloader...
require __DIR__.'/../vendor/autoload.php';

// Bootstrap Laravel and handle the request...
/** @var Application $app */
$app = require_once __DIR__.'/../bootstrap/app.php';

$app->handleRequest(Request::capture());
