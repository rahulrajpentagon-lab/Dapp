<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Child Safety | Ixoya Admin</title>
  <link rel="stylesheet" href="{{ asset('css/admin-workspace.css') }}?v=compact-dashboard">
  <link rel="stylesheet" href="{{ asset('css/child-safety.css') }}">
  <script type="module" src="{{ asset('js/child-safety-admin.js') }}"></script>
</head>
<body class="ix-safety-admin">
  <div class="ix-admin ix-safety-shell">
  <aside class="ix-sidebar ix-safety-sidebar">
    <a href="{{ url('/admin') }}" class="ix-admin-brand" aria-label="Ixoya dashboard">
      <img src="{{ asset('ixoya-wordmark.png') }}" alt="Ixoya" width="88">
    </a>
    <nav class="ix-admin-nav" aria-label="Admin">
      @foreach ([
        'Overview' => ['Dashboard' => '/admin'],
        'People' => ['Members' => '/admin/members', 'Women' => '/admin/members?gender=Woman', 'Men' => '/admin/members?gender=Man'],
        'Finance' => ['Earnings & payouts' => '/admin/female-earnings', 'Packages' => '/admin/coin-settings#offers', 'Wallet rates' => '/admin/coin-settings'],
        'Operations' => ['Child safety' => '/admin/child-safety', 'Reports' => '/admin/reports', 'Support' => '/admin/support', 'Popups' => '/admin/popups', 'Settings' => '/admin/accounts'],
      ] as $group => $links)
        <section class="ix-admin-nav-section">
          <h2>{{ $group }}</h2>
          @foreach ($links as $label => $path)
            <a class="ix-admin-link{{ $label === 'Child safety' ? ' active' : '' }}" href="{{ url($path) }}"
              @if ($label === 'Child safety') aria-current="page" @endif>{{ $label }}</a>
          @endforeach
        </section>
      @endforeach
    </nav>
  </aside>
  <main aria-label="Child safety reports">
    <header class="ix-safety-heading"><h1>Child safety</h1><strong id="urgent" role="status"></strong>
      <a class="ix-button" href="{{ url('/admin') }}">Admin dashboard</a>
    </header>
    <p id="status" role="status"></p>
    <section id="queue" class="ix-safety-panel" hidden>
      <div class="ix-safety-controls">
        <label>Investigation status <select id="filter"><option value="">All statuses</option><option value="new">New</option><option value="investigating">Investigating</option><option value="escalated">Escalated</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select></label>
        <label>Search <input id="search" type="search" placeholder="Reason or ID" maxlength="80"></label>
        <label>From <input id="from" type="date"></label>
        <label>To <input id="to" type="date"></label>
        <label>Sort <select id="sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
        <button id="refresh" type="button">Refresh reports</button>
      </div>
      <div class="ix-safety-table-wrap" tabindex="0" aria-label="Child safety cases">
        <table class="ix-safety-table">
          <thead><tr><th>ID</th><th>Member</th><th>Reason</th><th>Priority</th><th>Status</th><th>Received</th><th>Action</th></tr></thead>
          <tbody id="reports"></tbody>
        </table>
      </div>
      <div class="ix-safety-controls">
        <label>Rows <select id="perPage"><option>10</option><option>25</option><option>50</option><option>100</option></select></label>
        <button id="previous" type="button">Previous</button><span id="page"></span><button id="next" type="button">Next</button>
      </div>
    </section>
    <section id="case" class="ix-safety-panel" hidden>
      <h2 id="case-title"></h2>
      <p id="case-summary"></p>
      <p id="case-details" class="ix-safety-details"></p>
      <div class="ix-safety-controls">
        <label>Set investigation status <select id="case-status"><option value="new">New</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select></label>
        <button id="save-status" type="button">Save status</button>
        <button id="suspend" type="button" class="ix-danger">Suspend account</button>
        <button id="remove" type="button" class="ix-danger">Remove reported message</button>
      </div>
      <form id="referral">
        <h3>Record an authority referral</h3>
        <p>Record the referral after sending it through the official reporting channel. Enter the reference number only.</p>
        <div class="ix-safety-controls">
          <label>Authority <input name="authority" required maxlength="150"></label>
          <label>Referral reference <input name="reference" required maxlength="150"></label>
          <button type="submit">Record referral</button>
        </div>
      </form>
      <h3>Audit history</h3>
      <ol id="events" class="ix-safety-cases"></ol>
    </section>
  </main>
  </div>
</body>
</html>
