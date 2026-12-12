@php
  $siteName = 'Ixoya';
  $title = 'Ixoya – Meet New People, Chat & Video Call';
  $description = 'Meet new people on Ixoya, a friendship and matchmaking platform for adults 18+. Create a free account and connect through chat, voice, or video calls.';
  $canonical = rtrim((string) env('SITE_URL', 'https://ixoya.com'), '/').'/';
  $ogImage = $canonical.'images/ixoya-connect-social-v2.jpg';
  $heroAlt = 'Illustration of a smiling couple beside an Ixoya profile preview';
  $logo = $canonical.'ixoya-logo.png';
  $supportEmail = (string) env('SUPPORT_EMAIL', 'info@ixoya.com');
  $apkReady = is_file(public_path('downloads/ixoya.apk'));
  $apkUrl = $apkReady ? url('/downloads/ixoya.apk') : url('/login');
  $faqs = [
    ['Is Ixoya free to use?', 'Creating an account is free. Paid conversations use your wallet at the rates shown before you connect. Ixoya is for adults aged 18 and over.'],
    ['How is my privacy protected?', 'You can use photo masking to change how photos appear in Discover. Ixoya stores original media and verification uploads, and other participants may capture shared content.'],
    ['Can I make audio and video calls?', 'Yes. You can chat or connect by voice or video when both people are ready. Check the displayed rates before starting a paid interaction.'],
    ['How do I verify my profile?', 'Open your profile and follow the verification prompts. Live-media checks help with account review.'],
    ['Can I earn on Ixoya?', 'Eligible women communicators may earn from paid conversations. See the earnings policy for eligibility, rates and withdrawal details.'],
  ];
  $features = [
    ['chat', 'Chat Instantly', 'Text and get to know new people'],
    ['phone', 'Audio Calls', 'Have real conversations'],
    ['video', 'Video Calls', 'See and connect face-to-face'],
    ['people', 'Meet New People', 'Discover profiles and make connections'],
    ['gift', 'Earn on Ixoya', 'Eligible users can earn through conversations'],
  ];
  $steps = [
    ['person', 'Create Your Account', 'Sign up for free.', '/register'],
    ['profile', 'Set Up Your Profile', 'Add photos and follow the verification prompts.', '/login'],
    ['chat', 'Chat, Call & Connect', 'Start conversations with new people.', '/login'],
  ];
  $benefits = [
    ['shield', 'Profile Checks', 'Review profile verification.', '/safety'],
    ['lock', 'Privacy Controls', 'Choose how photos appear.', '/privacy'],
    ['bolt', 'Easy to Use', 'Create a profile and explore.', '/register'],
    ['people', 'Real Interactions', 'Chat, call and connect.', '/about'],
    ['diamond', 'Clear Pricing', 'See rates before you connect.', '/pricing'],
  ];
  $footerLinks = [
    'Quick Links' => ['Home' => '/', 'How It Works' => '#how-it-works', 'Safety' => '/safety', 'FAQ' => '#faq', 'About Us' => '/about'],
    'Support' => ['Contact Us' => '/contact', 'Grievance Contact' => '/grievance', 'Pricing' => '/pricing', 'Communicator Earnings' => '/earnings'],
    'Legal' => ['Privacy Policy' => '/privacy', 'Terms of Service' => '/terms', 'Community Guidelines' => '/guidelines', 'Account Deletion' => '/delete-account', 'Child Safety' => '/child-safety', 'Refunds' => '/refund', 'Payment Policy' => '/payment'],
  ];
@endphp
<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="theme-color" content="#1a0b2e">
  <meta name="color-scheme" content="dark">

  <title>{{ $title }}</title>
  <meta name="description" content="{{ $description }}">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
  <meta name="author" content="{{ $siteName }}">
  <meta name="application-name" content="{{ $siteName }}">
  
  <link rel="canonical" href="{{ $canonical }}">
  <link rel="alternate" hreflang="en-IN" href="{{ $canonical }}">
  <link rel="alternate" hreflang="x-default" href="{{ $canonical }}">

  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{{ $siteName }}">
  <meta property="og:title" content="{{ $title }}">
  <meta property="og:description" content="{{ $description }}">
  <meta property="og:url" content="{{ $canonical }}">
  <meta property="og:image" content="{{ $ogImage }}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="646">
  <meta property="og:image:alt" content="{{ $heroAlt }}">
  <meta property="og:locale" content="en_IN">

  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{{ $title }}">
  <meta name="twitter:description" content="{{ $description }}">
  <meta name="twitter:image" content="{{ $ogImage }}">
  <meta name="twitter:image:alt" content="{{ $heroAlt }}">

  <link rel="icon" href="{{ asset('favicon.ico') }}" sizes="any">
  <link rel="icon" type="image/png" sizes="32x32" href="{{ asset('favicon-32x32.png') }}">
  <link rel="icon" type="image/png" sizes="192x192" href="{{ asset('favicon-192x192.png') }}">
  <link rel="icon" type="image/svg+xml" href="{{ asset('favicon.svg') }}">
  <link rel="apple-touch-icon" href="{{ asset('apple-touch-icon.png') }}">

  <link rel="stylesheet" href="{{ asset('css/home.css') }}?v={{ filemtime(public_path('css/home.css')) }}">

  @php
  $structuredData = [
    '@context' => 'https://schema.org',
    '@graph' => [
      [
        '@type' => 'Organization',
        '@id' => $canonical.'#organization',
        'name' => $siteName,
        'url' => $canonical,
        'logo' => $logo,
        'email' => $supportEmail,
        'legalName' => config('business.operator'),
        'address' => ['@type' => 'PostalAddress', 'streetAddress' => config('business.address'), 'addressCountry' => 'IN'],
        'description' => $description,
      ],
      [
        '@type' => 'WebSite',
        '@id' => $canonical.'#website',
        'name' => $siteName,
        'url' => $canonical,
        'description' => $description,
        'inLanguage' => 'en-IN',
        'publisher' => ['@id' => $canonical.'#organization'],
      ],
      [
        '@type' => 'SoftwareApplication',
        'name' => $siteName,
        'applicationCategory' => 'LifestyleApplication',
        'operatingSystem' => 'Android, Web',
        'description' => $description,
        'url' => $canonical,
        'image' => $logo,
        'downloadUrl' => $apkReady ? $apkUrl : null,
      ],
      [
        '@type' => 'WebPage',
        '@id' => $canonical.'#webpage',
        'url' => $canonical,
        'name' => $title,
        'description' => $description,
        'isPartOf' => ['@id' => $canonical.'#website'],
        'primaryImageOfPage' => ['@type' => 'ImageObject', 'url' => $ogImage, 'width' => 1200, 'height' => 646],
        'inLanguage' => 'en-IN',
      ],
      [
        '@type' => 'FAQPage',
        'mainEntity' => array_map(static fn (array $item) => [
          '@type' => 'Question',
          'name' => $item[0],
          'acceptedAnswer' => ['@type' => 'Answer', 'text' => $item[1]],
        ], $faqs),
      ],
    ],
  ];
  @endphp
  <script type="application/ld+json">
  {!! json_encode($structuredData, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) !!}
  </script>
</head>
<body>
  <svg class="icon-library" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <symbol id="i-heart" viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></symbol>
    <symbol id="i-chat" viewBox="0 0 24 24"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 5h10M7 13h7"/></symbol>
    <symbol id="i-phone" viewBox="0 0 24 24"><path d="m5 3 4 4-2 3a16 16 0 0 0 7 7l3-2 4 4-2 2C13 24 0 11 3 5Z"/></symbol>
    <symbol id="i-video" viewBox="0 0 24 24"><rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-4v12l-6-4"/></symbol>
    <symbol id="i-people" viewBox="0 0 24 24"><circle cx="12" cy="7" r="3"/><path d="M6 21v-2a6 6 0 0 1 12 0v2ZM5 5a3 3 0 0 0 0 6m14-6a3 3 0 0 1 0 6M2 19v-2a4 4 0 0 1 3-4m17 6v-2a4 4 0 0 0-3-4"/></symbol>
    <symbol id="i-person" viewBox="0 0 24 24"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 7 0 0 1 11-6m5 0v8m-4-4h8"/></symbol>
    <symbol id="i-profile" viewBox="0 0 24 24"><rect x="2" y="2" width="17" height="20" rx="2"/><circle cx="10" cy="8" r="2.5"/><path d="M5 17a5 5 0 0 1 8-3m3 4 2 2 4-5"/></symbol>
    <symbol id="i-gift" viewBox="0 0 24 24"><path d="M3 11h18V7H3Zm2 0v10h14V11M12 7v14m0-14H8a2.5 2.5 0 1 1 2.1-4L12 7Zm0 0h4a2.5 2.5 0 1 0-2.1-4L12 7Z"/></symbol>
    <symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6Z"/><path d="m8 12 3 3 5-6"/></symbol>
    <symbol id="i-lock" viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/></symbol>
    <symbol id="i-bolt" viewBox="0 0 24 24"><path d="m13 2-9 12h7l-1 8 10-12h-7Z"/></symbol>
    <symbol id="i-diamond" viewBox="0 0 24 24"><path d="m12 22-10-13 4-6h12l4 6Zm-10-13h20M9 3 7 9l5 13 5-13-2-6"/></symbol>
    <symbol id="i-arrow" viewBox="0 0 24 24"><path d="M4 12h15m-6-6 6 6-6 6"/></symbol>
    <symbol id="i-play" viewBox="0 0 24 24"><path d="m7 4 14 8-14 8Z" fill="currentColor" stroke="none"/></symbol>
  </svg>
  <div class="hero">
    <header class="site-header wrap">
      <a class="brand" href="{{ url('/') }}" aria-label="Ixoya home">
        <img src="{{ asset('ixoya-wordmark-640-v1.webp') }}" alt="Ixoya" width="640" height="320">
      </a>
      <nav class="site-nav" aria-label="Main navigation">
        <a href="{{ url('/') }}" aria-current="page">Home</a>
        <a href="#how-it-works">How It Works</a>
        <a href="{{ url('/safety') }}">Safety</a>
        <a href="#faq">FAQ</a>
        <a href="{{ url('/about') }}">About</a>
      </nav>
      <div class="header-actions">
        <a class="button outline" href="{{ url('/login') }}">Login</a>
        <a class="button primary" href="{{ url('/register') }}">Create Free Account</a>
      </div>
    </header>
    <section class="hero-content wrap" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="hero-tag">✨ Meet • Chat • Video Call • Connect</p>
        <h1 id="hero-title">Connect with<br><span>Real People</span> <svg class="icon"><use href="#i-heart"/></svg></h1>
        <p class="hero-description">A friendly space for adults to meet new people, make friends, and enjoy real conversations.</p>
        <div class="hero-actions">
          <a class="button primary" href="{{ url('/register') }}">Create Free Account <svg class="icon"><use href="#i-arrow"/></svg></a>
          <a class="button outline" href="#how-it-works"><svg class="icon"><use href="#i-play"/></svg> How It Works</a>
        </div>
        <ul class="trust">
          <li><a href="{{ url('/safety') }}"><svg class="icon"><use href="#i-shield"/></svg> Safety Tools</a></li>
          <li><a href="{{ url('/safety') }}"><svg class="icon"><use href="#i-people"/></svg> Profile Checks</a></li>
          <li><a href="{{ url('/privacy') }}"><svg class="icon"><use href="#i-lock"/></svg> Privacy Controls</a></li>
        </ul>
      </div>
      <img class="hero-art"
        src="{{ asset('images/ixoya-connect-800-v2.webp') }}"
        srcset="{{ asset('images/ixoya-connect-480-v2.webp') }} 480w,
                {{ asset('images/ixoya-connect-800-v2.webp') }} 800w,
                {{ asset('images/ixoya-connect-1280-v2.webp') }} 1280w,
                {{ asset('images/ixoya-connect-1600-v2.webp') }} 1600w"
        sizes="(max-width: 660px) 90vw, (max-width: 730px) 594px, (max-width: 1362px) 58vw, 790px"
        alt="{{ $heroAlt }}" width="1710" height="920" fetchpriority="high">
    </section>
  </div>

  <main>
    <ul class="feature-strip wrap" aria-label="Ixoya features">
      @foreach($features as [$icon, $title, $text])
        <li><span class="feature-icon"><svg class="icon"><use href="#i-{{ $icon }}"/></svg></span><div><strong>{{ $title }}</strong><p>{{ $text }}</p></div></li>
      @endforeach
    </ul>

    <section class="steps" id="how-it-works" aria-labelledby="steps-title">
      <div class="wrap steps-inner">
        @foreach(['left', 'right'] as $side)
          <div class="portrait portrait-{{ $side }}" aria-hidden="true"><img src="{{ asset('images/ixoya-portrait-'.$side.'-v2.webp') }}" alt="" width="320" height="400" loading="lazy" decoding="async"><span><svg class="icon"><use href="#i-heart"/></svg></span></div>
        @endforeach
        <p class="eyebrow centered">How It Works</p>
        <h2 id="steps-title">Start Connecting in 3 Simple Steps</h2>
        <ol class="step-list">
          @foreach($steps as [$icon, $title, $text, $link])
            <li><span class="step-icon"><svg class="icon"><use href="#i-{{ $icon }}"/></svg><span>{{ $loop->iteration }}</span></span><h3><a href="{{ url($link) }}">{{ $title }}</a></h3><p>{{ $text }}</p></li>
          @endforeach
        </ol>
      </div>
    </section>

    <div class="lower-page">
      <section class="benefits wrap" aria-labelledby="benefits-title">
        <div>
          <p class="eyebrow">Why Ixoya</p>
          <h2 id="benefits-title">A Better Way to<br><span>Meet &amp; Connect</span></h2>
          <p>Meet new people and decide how you want to connect, from a first message to a video call.</p>
        </div>
        <ul class="benefit-list">
          @foreach($benefits as [$icon, $title, $text, $link])
            <li><a href="{{ url($link) }}"><svg class="icon"><use href="#i-{{ $icon }}"/></svg><strong>{{ $title }}</strong><span>{{ $text }}</span></a></li>
          @endforeach
        </ul>
      </section>

      <nav class="highlight-bar wrap" aria-label="Explore Ixoya">
        <a href="#how-it-works"><svg class="icon"><use href="#i-people"/></svg><span><strong>Meet</strong>Discover profiles</span></a>
        <a href="{{ url('/safety') }}"><svg class="icon"><use href="#i-heart"/></svg><span><strong>Connect</strong>Get to know people</span></a>
        <a href="#conversation"><svg class="icon"><use href="#i-video"/></svg><span><strong>Chat &amp; Call</strong>Choose how to talk</span></a>
        <a href="{{ url('/earnings') }}"><svg class="icon"><use href="#i-gift"/></svg><span><strong>Earn</strong>See eligibility</span></a>
      </nav>

      <section class="conversations wrap" id="conversation" aria-labelledby="conversation-title">
        <p class="eyebrow centered">Make the First Move</p>
        <h2 id="conversation-title">Start with a Conversation <span aria-hidden="true">♥</span></h2>
        <div class="conversation-list">
          <article><img src="{{ asset('images/ixoya-portrait-left-v2.webp') }}" alt="" width="320" height="400" loading="lazy" decoding="async"><div><h3>Break the ice</h3><p>“What’s something you could talk about for hours?”</p></div></article>
          <article><img src="{{ asset('images/ixoya-portrait-right-v2.webp') }}" alt="" width="320" height="400" loading="lazy" decoding="async"><div><h3>Find common ground</h3><p>“What’s your favorite way to spend a weekend?”</p></div></article>
          <article><span class="feature-icon"><svg class="icon"><use href="#i-video"/></svg></span><div><h3>Make time to talk</h3><p>“Want to continue this over a voice or video call?”</p></div></article>
        </div>
      </section>

      <section class="faq wrap" id="faq" aria-labelledby="faq-title">
        <div>
          <p class="eyebrow">FAQ</p>
          <h2 id="faq-title">Frequently<br> Asked Questions</h2>
          <p>Find answers to common questions about Ixoya.</p>
          <svg class="icon faq-art"><use href="#i-chat"/></svg>
        </div>
        <div class="faq-list">
          @foreach($faqs as [$question, $answer])
            <details @if($loop->first) open @endif>
              <summary>{{ $question }}</summary><p>{{ $answer }}</p>
            </details>
          @endforeach
        </div>
      </section>

      <section class="signup wrap" aria-labelledby="signup-title">
        <svg class="icon"><use href="#i-heart"/></svg>
        <div><h2 id="signup-title">Ready to Meet New People?</h2><p>Join Ixoya to start conversations and make new friends.</p></div>
        <a class="button light" href="{{ url('/register') }}">Create Free Account <svg class="icon"><use href="#i-arrow"/></svg></a>
      </section>

      <footer class="site-footer wrap">
        <div class="footer-grid">
          <div>
            <a class="brand" href="{{ url('/') }}" aria-label="Ixoya home">
              <img src="{{ asset('ixoya-wordmark-640-v1.webp') }}" alt="Ixoya" width="640" height="320" loading="lazy">
            </a>
            <p>Adults 18+ only</p>
          </div>
          @foreach($footerLinks as $group => $links)
            <nav aria-label="{{ $group }}"><h2>{{ $group }}</h2>
              @foreach($links as $label => $link)
                <a href="{{ str_starts_with($link, '#') ? $link : url($link) }}">{{ $label }}</a>
              @endforeach
            </nav>
          @endforeach
          <div>
            <h2>Get the App</h2>
            <a class="button outline" href="{{ $apkUrl }}" @if($apkReady) download="ixoya.apk" @endif>{{ $apkReady ? 'Download Android APK' : 'Open Web App' }}</a>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© {{ date('Y') }} Ixoya. All rights reserved.</span>
          <span>Operated by {{ config('business.operator') }} · {{ config('business.address') }} · <a href="mailto:{{ config('business.support_email') }}">{{ config('business.support_email') }}</a></span>
        </div>
      </footer>
    </div>
  </main>
  <script>
    const menu = document.querySelector('.site-nav');
    const homeLink = menu.querySelector('[aria-current="page"]');
    const sectionLinks = [...menu.querySelectorAll('a[href^="#"]')];

    function updateCurrentMenuLink() {
      const sectionLink = sectionLinks.find(link => link.hash === window.location.hash);

      for (const link of sectionLinks) {
        if (link === sectionLink) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }

      if (sectionLink) homeLink.removeAttribute('aria-current');
      else homeLink.setAttribute('aria-current', 'page');
    }

    updateCurrentMenuLink();
    window.addEventListener('hashchange', updateCurrentMenuLink);
  </script>
</body>
</html>
