<?php

use App\Http\Controllers\Api\AdminAuthController;
use App\Http\Controllers\Api\AdminBankVerificationController;
use App\Http\Controllers\Api\AdminBusinessController;
use App\Http\Controllers\Api\AdminCallUsageController;
use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\AdminDiscoveryCatalogController;
use App\Http\Controllers\Api\AdminReferralController;
use App\Http\Controllers\Api\AdminSupportTicketController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CallController;
use App\Http\Controllers\Api\ChatController;
use App\Http\Controllers\Api\ChildSafetyController;
use App\Http\Controllers\Api\ConnectionsController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\DiscoverController;
use App\Http\Controllers\Api\EarningsController;
use App\Http\Controllers\Api\MediaController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PopupNotificationController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\PublicCoinSettingsController;
use App\Http\Controllers\Api\PulseController;
use App\Http\Controllers\Api\ReferralController;
use App\Http\Controllers\Api\RegisterController;
use App\Http\Controllers\Api\SupportTicketController;
use App\Http\Controllers\Api\TalkPlanController;
use App\Http\Controllers\Api\TalkUsageController;
use App\Http\Controllers\Api\VerificationController;
use App\Http\Middleware\AdminKey;
use App\Http\Middleware\TouchUserPresence;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn () => response()->json([
    'ok' => true,
    'app' => 'Ixoya',
    'db' => 'mydate_db',
]));

Route::get('/coin-settings/public', PublicCoinSettingsController::class)->middleware('throttle:60,1');

Route::get('/register/meta', [RegisterController::class, 'meta']);

// Clear originals: temporary signed URL (for <img>) or Bearer owner. Never used in public cards.
Route::get('/media/photos/{userId}/{index}', [MediaController::class, 'ownerPhoto'])
    ->whereNumber('userId')
    ->whereNumber('index')
    ->name('media.owner-photo');

Route::post('/webhooks/cashfree', [TalkPlanController::class, 'webhook']);
Route::post('/webhooks/razorpay', [TalkPlanController::class, 'razorpayWebhook']);
Route::post('/webhooks/razorpayx', [AdminController::class, 'razorpayXPayoutWebhook']);

Route::post('/auth/otp', [AuthController::class, 'requestOtp']);
Route::post('/auth/verify', [AuthController::class, 'verifyOtp'])->middleware('throttle:20,1');

Route::post('/admin/login', [AdminAuthController::class, 'login'])->middleware('throttle:12,1');
Route::post('/admin/password/forgot', [AdminAuthController::class, 'forgot'])->middleware('throttle:6,1');
Route::post('/admin/password/reset', [AdminAuthController::class, 'reset'])->middleware('throttle:10,1');

Route::get('/admin/withdrawals/{id}/verification-video', [AdminController::class, 'withdrawalVerificationVideo'])
    ->whereNumber('id')->middleware('signed')->name('admin.withdrawals.verification-video');
Route::get('/admin/gender-verifications/{id}/video', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'video'])
    ->whereNumber('id')->middleware('signed')->name('admin.gender-verifications.video');

Route::middleware([AdminKey::class])->prefix('admin')->group(function () {
    Route::get('/me', [AdminController::class, 'me']);
    Route::delete('/session', [AdminController::class, 'logout']);
    Route::get('/accounts', [AdminController::class, 'adminAccounts']);
    Route::post('/accounts', [AdminController::class, 'storeAdminAccount']);
    Route::patch('/accounts', [AdminController::class, 'updateAdminAccount']);
    Route::get('/stats', [AdminController::class, 'stats']);
    Route::get('/business', [AdminBusinessController::class, 'show']);
    Route::prefix('recharges')->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\AdminRechargeController::class, 'index']);
        Route::get('/export', [\App\Http\Controllers\Api\AdminRechargeController::class, 'export'])->middleware('throttle:12,1');
        Route::get('/payments/{id}', [\App\Http\Controllers\Api\AdminRechargeController::class, 'payment'])->whereNumber('id');
        Route::get('/members/{id}', [\App\Http\Controllers\Api\AdminRechargeController::class, 'member'])->whereNumber('id');
        Route::post('/payments/{id}/note', [\App\Http\Controllers\Api\AdminRechargeController::class, 'note'])->whereNumber('id')->middleware('throttle:20,1');
        Route::post('/payments/{id}/recheck', [\App\Http\Controllers\Api\AdminRechargeController::class, 'recheck'])->whereNumber('id')->middleware('throttle:12,1');
        Route::post('/payments/{id}/refund', [\App\Http\Controllers\Api\AdminRechargeController::class, 'refund'])->whereNumber('id')->middleware('throttle:8,1');
        Route::post('/members/{id}/adjust', [\App\Http\Controllers\Api\AdminRechargeController::class, 'adjust'])->whereNumber('id')->middleware('throttle:12,1');
    });
    Route::get('/business/razorpay-balance', [AdminController::class, 'razorpayBalance']);
    Route::post('/business/expenses', [AdminBusinessController::class, 'recordExpense']);
    Route::post('/business/expenses/{id}/receipt', [AdminBusinessController::class, 'uploadReceipt'])->whereNumber('id');
    Route::get('/business/expenses/{id}/receipt', [AdminBusinessController::class, 'downloadReceipt'])->whereNumber('id');
    Route::get('/call-usage', AdminCallUsageController::class);
    Route::get('/call-usage/records', [AdminCallUsageController::class, 'records']);
    Route::get('/reports', [AdminController::class, 'reports']);
    Route::get('/child-safety', [ChildSafetyController::class, 'index']);
    Route::delete('/child-safety/session', [ChildSafetyController::class, 'logout']);
    Route::get('/child-safety/{id}', [ChildSafetyController::class, 'show'])->whereNumber('id');
    Route::patch('/child-safety/{id}', [ChildSafetyController::class, 'update'])->whereNumber('id')->middleware('throttle:60,1');
    Route::get('/discovery-catalog', [AdminDiscoveryCatalogController::class, 'show']);
    Route::put('/discovery-catalog', [AdminDiscoveryCatalogController::class, 'update']);
    Route::get('/coin-settings', [AdminController::class, 'coinSettings']);
    Route::put('/coin-settings', [AdminController::class, 'updateCoinSettings']);
    Route::get('/bank-verifications', [AdminBankVerificationController::class, 'index']);
    Route::post('/bank-verifications/queue-existing', [AdminBankVerificationController::class, 'queueExisting']);
    Route::patch('/bank-verifications/{id}', [AdminBankVerificationController::class, 'update'])->whereNumber('id');
    Route::get('/gender-verifications/dashboard', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'dashboard']);
    Route::put('/gender-verifications/settings', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'updateSettings']);
    Route::get('/gender-verifications/campaigns', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'campaigns']);
    Route::post('/gender-verifications/campaigns', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'storeCampaign']);
    Route::patch('/gender-verifications/campaigns/{id}', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'updateCampaign'])->whereNumber('id');
    Route::post('/gender-verifications/preview-audience', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'previewAudience']);
    Route::get('/gender-verifications/submissions', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'submissions']);
    Route::post('/gender-verifications/{id}/review', [\App\Http\Controllers\Api\AdminGenderVerificationController::class, 'review'])->whereNumber('id');
    Route::get('/referrals', [AdminReferralController::class, 'index']);
    Route::get('/referrals/settings', [AdminReferralController::class, 'settings']);
    Route::put('/referrals/settings', [AdminReferralController::class, 'updateSettings']);
    Route::patch('/referrals/{id}', [AdminReferralController::class, 'update'])->whereNumber('id');
    Route::get('/popups', [AdminController::class, 'popups']);
    Route::post('/popups', [AdminController::class, 'storePopup']);
    Route::put('/popups/{id}', [AdminController::class, 'updatePopup']);
    Route::delete('/popups/{id}', [AdminController::class, 'destroyPopup']);
    Route::get('/withdrawals', [AdminController::class, 'withdrawals']);
    Route::get('/withdrawal-settings', [AdminController::class, 'withdrawalSettings']);
    Route::put('/withdrawal-settings', [AdminController::class, 'updateWithdrawalSettings']);
    Route::patch('/withdrawals/{id}', [AdminController::class, 'updateWithdrawal']);
    Route::get('/female-earnings', [AdminController::class, 'femaleEarnings']);
    Route::get('/female-earnings/settlements', [AdminController::class, 'femaleEarningsSettlements']);
    Route::post('/female-earnings/{id}/payout', [AdminController::class, 'payFemaleEarnings']);
    Route::post('/female-earnings/{id}/manual-payout', [AdminController::class, 'recordManualFemalePayout']);
    Route::post('/female-earnings/payouts/{id}/refresh', [AdminController::class, 'refreshFemalePayout']);
    Route::get('/users', [AdminController::class, 'users']);
    Route::get('/users/{id}', [AdminController::class, 'show']);
    Route::get('/users/{id}/review', [AdminController::class, 'memberReview'])->whereNumber('id');
    Route::post('/users/{id}/review', [AdminController::class, 'reviewMember'])->whereNumber('id');
    Route::get('/users/{id}/payout-verification', [AdminController::class, 'memberPayoutVerification'])->whereNumber('id');
    Route::post('/users/{id}/payout-reverification', [AdminController::class, 'requestPayoutReverification'])->whereNumber('id');
    Route::patch('/users/{id}', [AdminController::class, 'update']);
    Route::get('/users/{id}/chats', [AdminController::class, 'userChats']);
    Route::get('/users/{id}/chats/{conversationId}', [AdminController::class, 'userChatThread']);
    Route::get('/support-tickets', [AdminSupportTicketController::class, 'index']);
    Route::get('/support-tickets/{id}', [AdminSupportTicketController::class, 'show']);
    Route::patch('/support-tickets/{id}', [AdminSupportTicketController::class, 'update']);
    Route::prefix('support-chat')->controller(\App\Http\Controllers\Api\AdminSupportChatController::class)->group(function () {
        Route::get('/overview', 'overview');
        Route::get('/badge', 'badge');
        Route::get('/threads', 'index');
        Route::get('/settings', 'settings');
        Route::put('/settings', 'saveSettings')->middleware('throttle:12,1');
        Route::get('/threads/{id}', 'show')->whereNumber('id');
        Route::patch('/threads/{id}', 'update')->whereNumber('id')->middleware('throttle:45,1');
        Route::post('/threads/{id}/messages', 'send')->whereNumber('id')->middleware('throttle:45,1');
        Route::post('/threads/{id}/read', 'read')->whereNumber('id')->middleware('throttle:60,1');
        Route::post('/threads/{id}/typing', 'typing')->whereNumber('id')->middleware('throttle:30,1');
        Route::get('/attachments/{id}', 'attachment')->whereNumber('id');
    });
});

Route::middleware(['auth:sanctum', TouchUserPresence::class])->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/presence', [AuthController::class, 'presence']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);

    Route::post('/register/complete', [RegisterController::class, 'complete']);
    Route::post('/register/photos', [RegisterController::class, 'uploadPhoto']);
    Route::post('/register/verification', [VerificationController::class, 'store']);
    Route::get('/verification/pending', [\App\Http\Controllers\Api\GenderVerificationController::class, 'pending']);
    Route::post('/verification/challenge', [\App\Http\Controllers\Api\GenderVerificationController::class, 'challenge'])->middleware('throttle:10,1');
    Route::post('/verification/submit', [\App\Http\Controllers\Api\GenderVerificationController::class, 'submit'])->middleware('throttle:10,1');

    Route::get('/talk-plans', [TalkPlanController::class, 'index']);
    Route::post('/talk-plans/purchase', [TalkPlanController::class, 'purchase']);
    Route::post('/talk-plans/purchase/confirm', [TalkPlanController::class, 'confirm']);
    Route::get('/wallet/recharges', [TalkPlanController::class, 'rechargeHistory']);
    Route::get('/talk-usages', [TalkUsageController::class, 'index']);
    Route::post('/talk-usages/chat/{id}/end', [TalkUsageController::class, 'endChat']);

    Route::get('/dashboard', [DashboardController::class, 'index']);
    Route::get('/pulse', [PulseController::class, 'index']);

    Route::get('/earnings', [EarningsController::class, 'show']);
    Route::get('/referrals', [ReferralController::class, 'show']);
    Route::get('/earnings/activity', [EarningsController::class, 'dayActivity']);
    Route::get('/earnings/withdrawals', [EarningsController::class, 'withdrawals']);
    Route::post('/earnings/withdraw', [EarningsController::class, 'withdraw']);
    Route::post('/earnings/withdrawal-verification/challenge', [EarningsController::class, 'verificationChallenge'])->middleware('throttle:10,1');
    Route::post('/earnings/withdrawal-verification', [EarningsController::class, 'submitVerification'])->middleware('throttle:10,1');
    Route::post('/earnings/withdrawals/{id}/cancel', [EarningsController::class, 'cancel']);

    Route::get('/discover', [DiscoverController::class, 'index']);
    Route::post('/discover/{id}/like', [DiscoverController::class, 'like']);
    Route::post('/discover/{id}/pass', [DiscoverController::class, 'pass']);

    Route::get('/connections/likes', [ConnectionsController::class, 'likes']);
    Route::get('/connections/sent', [ConnectionsController::class, 'sent']);
    Route::get('/connections/matches', [ConnectionsController::class, 'matches']);

    Route::get('/profile/me', [ProfileController::class, 'me']);
    Route::patch('/profile/me/city', [ProfileController::class, 'updateCity']);
    Route::get('/profile/blocks', [ProfileController::class, 'blocks']);
    Route::get('/profile/warnings', [ProfileController::class, 'warnings']);
    Route::delete('/profile/me', [ProfileController::class, 'deleteAccount']);
    Route::get('/profile/{id}', [ProfileController::class, 'show']);
    Route::patch('/settings', [ProfileController::class, 'updateSettings']);
    Route::post('/profile/{id}/block', [ProfileController::class, 'block']);
    Route::delete('/profile/{id}/block', [ProfileController::class, 'unblock']);
    Route::post('/profile/{id}/report', [ProfileController::class, 'report'])->middleware('throttle:12,1');

    Route::get('/chats', [ChatController::class, 'index']);
    Route::get('/chats/{id}', [ChatController::class, 'show']);
    Route::post('/chats/start/{profileId}', [ChatController::class, 'start']);
    Route::delete('/chats/{id}', [ChatController::class, 'destroy'])->whereNumber('id');
    Route::post('/chats/{id}/messages', [ChatController::class, 'send']);
    Route::post('/chats/{id}/messages/image', [ChatController::class, 'sendImage']);
    Route::post('/chats/{id}/messages/voice', [ChatController::class, 'sendVoice']);
    Route::post('/chats/{id}/messages/{messageId}/view-image', [ChatController::class, 'viewImage']);
    Route::post('/chats/{id}/messages/{messageId}/voice-played', [ChatController::class, 'voicePlayed']);
    Route::post('/chats/{id}/messages/{messageId}/delete', [ChatController::class, 'destroyMessage']);
    Route::delete('/chats/{id}/messages/{messageId}', [ChatController::class, 'destroyMessage'])->whereNumber('messageId');

    Route::post('/calls/start', [CallController::class, 'start']);
    Route::post('/calls/random', [CallController::class, 'random']);
    Route::get('/calls/incoming', [CallController::class, 'incoming']);
    Route::get('/calls/ice-servers', [CallController::class, 'iceServers']);
    Route::get('/calls/{id}', [CallController::class, 'show']);
    Route::post('/calls/{id}/connect', [CallController::class, 'connect']);
    Route::post('/calls/{id}/signal', [CallController::class, 'signal']);
    Route::get('/calls/{id}/agora-token', [CallController::class, 'agoraToken']);
    Route::post('/calls/{id}/end', [CallController::class, 'end']);
    Route::post('/calls/{id}/tick', [CallController::class, 'tick']);
    Route::post('/calls/{id}/rate', [CallController::class, 'rate']);

    Route::get('/popups/active', [PopupNotificationController::class, 'active']);
    Route::post('/popups/{id}/dismiss', [PopupNotificationController::class, 'dismiss']);
    Route::post('/popups/{id}/click', [PopupNotificationController::class, 'click']);

    Route::get('/support/tickets', [SupportTicketController::class, 'index']);
    Route::post('/support/tickets', [SupportTicketController::class, 'store'])->middleware('throttle:8,1');
    Route::get('/support/tickets/{id}', [SupportTicketController::class, 'show']);
    Route::post('/support/tickets/{id}/replies', [SupportTicketController::class, 'reply'])->middleware('throttle:12,1');
    Route::prefix('support/chat')->controller(\App\Http\Controllers\Api\SupportChatController::class)->group(function () {
        Route::get('/summary', 'summary');
        Route::post('/', 'start')->middleware('throttle:12,1');
        Route::get('/{id}', 'show')->whereNumber('id');
        Route::post('/{id}/messages', 'send')->whereNumber('id')->middleware('throttle:35,1');
        Route::post('/{id}/read', 'read')->whereNumber('id')->middleware('throttle:60,1');
        Route::post('/{id}/typing', 'typing')->whereNumber('id')->middleware('throttle:30,1');
        Route::get('/attachments/{id}', 'attachment')->whereNumber('id');
    });

    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::post('/notifications/push-token', [NotificationController::class, 'registerPushToken']);
    Route::post('/notifications/read-all', [NotificationController::class, 'markAllRead']);
    Route::post('/notifications/{id}/read', [NotificationController::class, 'markRead']);
});
