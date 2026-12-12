<?php

namespace Database\Seeders;

use App\Models\AppNotification;
use App\Models\Conversation;
use App\Models\Like;
use App\Models\Message;
use App\Models\TalkUsage;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

class DatabaseSeeder extends Seeder
{
    private function img(string $id, int $w = 900): string
    {
        return "https://images.unsplash.com/{$id}?auto=format&fit=crop&w={$w}&q=75";
    }

    public function run(): void
    {
        $profiles = [
            [
                'email' => 'amelia.hart@example.com', 'display_name' => 'Amelia Hart', 'dob' => '1997-03-12', 'gender' => 'Woman',
                'city' => 'Lisbon', 'country' => 'Portugal', 'languages' => ['Malayalam', 'English', 'Portuguese'],
                'education' => "Master's", 'occupation' => 'Working professional', 'marital_status' => 'Single', 'job' => 'Product designer',
                'bio' => 'I design calm digital products and spend weekends hunting for the best pastel de nata. Looking for someone curious, kind, and happy to wander a new neighborhood.',
                'interests' => ['Design', 'Travel', 'Coffee', 'Photography', 'Art'], 'verified' => true, 'online' => true,
                'compatibility' => 94, 'why' => 'You both prefer thoughtful conversation, share design and travel interests, and are open to a meaningful relationship.',
                'connection_type' => 'Meaningful relationship', 'distance_km' => 6, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1494790108377-be9c29b29330'), $this->img('photo-1524504388940-b1c1722653e1'), $this->img('photo-1488426862026-3ee34a7d66df')],
            ],
            [
                'email' => 'noah.bennett@example.com', 'display_name' => 'Noah Bennett', 'dob' => '1994-07-21', 'gender' => 'Man',
                'city' => 'Toronto', 'country' => 'Canada', 'languages' => ['Malayalam', 'English', 'French'],
                'education' => "Master's", 'occupation' => 'Working professional', 'job' => 'Architect',
                'bio' => 'I sketch buildings for a living and cook when I need to think. I like long walks, live music, and people who ask good questions.',
                'interests' => ['Art', 'Cooking', 'Music', 'Hiking', 'Coffee'], 'verified' => true, 'online' => false,
                'compatibility' => 88, 'why' => 'Shared creative work, a similar age range, and overlapping interests in art, food, and music.',
                'connection_type' => 'Dating', 'distance_km' => 18, 'last_active' => 'Active today',
                'photos' => [$this->img('photo-1500648767791-00dcc994a43e'), $this->img('photo-1506794778202-cad84cf45f1d'), $this->img('photo-1492562080023-ab3db95bfbce')],
            ],
            [
                'email' => 'sofia.rahman@example.com', 'display_name' => 'Sofia Rahman', 'dob' => '1999-01-08', 'gender' => 'Woman',
                'city' => 'Singapore', 'country' => 'Singapore', 'languages' => ['Malayalam', 'English', 'Bengali'],
                'education' => 'Doctorate', 'occupation' => 'Working professional', 'marital_status' => 'Single', 'job' => 'Research scientist',
                'bio' => 'Lab days, night markets, and a soft spot for science fiction. I want a friendship that can grow into something steady.',
                'interests' => ['Reading', 'Food', 'Travel', 'Movies', 'Volunteering'], 'verified' => true, 'online' => true,
                'compatibility' => 91, 'why' => 'You overlap on reading, food, and a preference for something steady rather than rushed.',
                'connection_type' => 'Friendship', 'distance_km' => 2, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1534528741775-53994a69daeb'), $this->img('photo-1529626455594-4ff0802cfb7e'), $this->img('photo-1544005313-94ddf0286df2')],
            ],
            [
                'email' => 'julian.okoye@example.com', 'display_name' => 'Julian Okoye', 'dob' => '1995-11-02', 'gender' => 'Man',
                'city' => 'London', 'country' => 'United Kingdom', 'languages' => ['Malayalam', 'English'],
                'education' => "Bachelor's", 'occupation' => 'Freelancer', 'job' => 'Session musician',
                'bio' => 'Guitar, late trains, and Sunday roasts. I am looking for easy conversation and someone who will split a concert ticket.',
                'interests' => ['Music', 'Cooking', 'Movies', 'Travel', 'Coffee'], 'verified' => true, 'online' => true,
                'compatibility' => 86, 'why' => 'Music and food are high on both lists, and you are both open to dating at a comfortable pace.',
                'connection_type' => 'Dating', 'distance_km' => 11, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1507003211169-0a1dd7228f2d'), $this->img('photo-1539571696357-5a69c17a67c6'), $this->img('photo-1504257432389-52343af06ae3')],
            ],
            [
                'email' => 'hana.sato@example.com', 'display_name' => 'Hana Sato', 'dob' => '2000-05-19', 'gender' => 'Woman',
                'city' => 'Kyoto', 'country' => 'Japan', 'languages' => ['Japanese', 'English', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Business owner', 'marital_status' => 'Single', 'job' => 'Ceramicist',
                'bio' => 'I run a small studio and like quiet mornings. Hoping to meet someone gentle, curious, and glad to try new cafes.',
                'interests' => ['Art', 'Coffee', 'Travel', 'Photography', 'Yoga'], 'verified' => false, 'online' => false,
                'compatibility' => 84, 'why' => 'A shared interest in art and calm, in-person time rather than constant messaging.',
                'connection_type' => 'Meaningful relationship', 'distance_km' => 40, 'last_active' => 'Active yesterday',
                'photos' => [$this->img('photo-1524502397800-2eeaad7c3fe5'), $this->img('photo-1517841905240-472988babdf9'), $this->img('photo-1479936343636-73cdc5aae0c3')],
            ],
            [
                'email' => 'mateo.alvarez@example.com', 'display_name' => 'Mateo Alvarez', 'dob' => '1992-09-14', 'gender' => 'Man',
                'city' => 'Mexico City', 'country' => 'Mexico', 'languages' => ['Spanish', 'English', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Business owner', 'job' => 'Restaurant owner',
                'bio' => 'I feed people for a living. When I am off the line I want long lunches, galleries, and someone who laughs easily.',
                'interests' => ['Cooking', 'Food', 'Art', 'Travel', 'Music'], 'verified' => true, 'online' => false,
                'compatibility' => 82, 'why' => 'Food, travel, and a similar hope for something warm and consistent.',
                'connection_type' => 'Open to connections', 'distance_km' => 25, 'last_active' => 'Active 3 hours ago',
                'photos' => [$this->img('photo-1488161628813-04466f872be2'), $this->img('photo-1463453091185-61582044d556'), $this->img('photo-1492562080023-ab3db95bfbce')],
            ],
            [
                'email' => 'priya.nair@example.com', 'display_name' => 'Priya Nair', 'dob' => '1998-02-27', 'gender' => 'Woman',
                'city' => 'Bengaluru', 'country' => 'India', 'state' => 'Karnataka', 'district' => 'Bengaluru Urban',
                'languages' => ['Malayalam', 'English', 'Tamil'],
                'education' => "Master's", 'occupation' => 'Working professional', 'marital_status' => 'Single', 'job' => 'Software engineer',
                'bio' => 'I build developer tools and unwind with dance class and filter coffee. Looking for kindness first, chemistry second.',
                'interests' => ['Dance', 'Coffee', 'Travel', 'Fitness', 'Movies'], 'verified' => true, 'online' => true,
                'compatibility' => 90, 'why' => 'Close in age, shared languages, and a mutual interest in an intentional connection.',
                'connection_type' => 'Meaningful relationship', 'distance_km' => 4, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1531746020798-e6953c6e8e04'), $this->img('photo-1520813792240-56fc4a3765a7'), $this->img('photo-1502823403499-6ccfcf4fb453')],
            ],
            [
                'email' => 'elias.marin@example.com', 'display_name' => 'Elias Marin', 'dob' => '1996-06-03', 'gender' => 'Man',
                'city' => 'Barcelona', 'country' => 'Spain', 'languages' => ['Malayalam', 'Spanish', 'English'],
                'education' => "Master's", 'occupation' => 'Freelancer', 'job' => 'Writer',
                'bio' => 'Essays, sea swims, and bookshops that stay open late. I would like a friend who might become something more.',
                'interests' => ['Reading', 'Travel', 'Yoga', 'Art', 'Coffee'], 'verified' => true, 'online' => true,
                'compatibility' => 93, 'why' => 'You both listed reading, travel, and an openness to friendship as well as dating.',
                'connection_type' => 'Friendship', 'distance_km' => 9, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1521119989659-a83eee488004'), $this->img('photo-1531384441138-2736e62e0919'), $this->img('photo-1500648767791-00dcc994a43e')],
            ],
            [
                'email' => 'chloe.dubois@example.com', 'display_name' => 'Chloe Dubois', 'dob' => '1993-12-01', 'gender' => 'Woman',
                'city' => 'Lyon', 'country' => 'France', 'languages' => ['French', 'English', 'Malayalam'],
                'education' => 'Doctorate', 'occupation' => 'Working professional', 'marital_status' => 'Divorced', 'job' => 'Physician',
                'bio' => 'Hospital weeks are full, so my off days are for markets and slow dinners. I value honesty and a good sense of humor.',
                'interests' => ['Cooking', 'Hiking', 'Travel', 'Reading', 'Pets'], 'verified' => true, 'online' => false,
                'compatibility' => 80, 'why' => 'Similar education preferences and a shared wish for unhurried time together.',
                'connection_type' => 'Dating', 'distance_km' => 30, 'last_active' => 'Active yesterday',
                'photos' => [$this->img('photo-1544005313-94ddf0286df2'), $this->img('photo-1494790108377-be9c29b29330'), $this->img('photo-1517841905240-472988babdf9')],
            ],
            [
                'email' => 'omar.farouk@example.com', 'display_name' => 'Omar Farouk', 'dob' => '1990-04-22', 'gender' => 'Man',
                'city' => 'Dubai', 'country' => 'United Arab Emirates', 'languages' => ['Arabic', 'English', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Freelancer', 'job' => 'Photographer',
                'bio' => 'I chase good light and better conversations. Hoping to meet someone grounded who still likes a spontaneous plan.',
                'interests' => ['Photography', 'Travel', 'Fitness', 'Coffee', 'Design'], 'verified' => false, 'online' => false,
                'compatibility' => 77, 'why' => 'Photography, travel, and a preference for flexible schedules line up.',
                'connection_type' => 'Open to connections', 'distance_km' => 55, 'last_active' => 'Active 2 days ago',
                'photos' => [$this->img('photo-1506794778202-cad84cf45f1d'), $this->img('photo-1539571696357-5a69c17a67c6'), $this->img('photo-1521119989659-a83eee488004')],
            ],
            [
                'email' => 'lena.vogt@example.com', 'display_name' => 'Lena Vogt', 'dob' => '2001-08-16', 'gender' => 'Woman',
                'city' => 'Berlin', 'country' => 'Germany', 'languages' => ['German', 'English', 'Malayalam'],
                'education' => "Master's", 'occupation' => 'Student', 'marital_status' => 'Single', 'job' => 'Graduate student',
                'bio' => 'Studying urban design, cycling everywhere, and always down for a gallery opening. Friendship first is perfect.',
                'interests' => ['Design', 'Art', 'Fitness', 'Music', 'Coffee'], 'verified' => true, 'online' => true,
                'compatibility' => 85, 'why' => 'Design and art overlap, and you both selected friendship as a welcome place to start.',
                'connection_type' => 'Friendship', 'distance_km' => 7, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1529626455594-4ff0802cfb7e'), $this->img('photo-1488426862026-3ee34a7d66df'), $this->img('photo-1464863979621-258859e62245')],
            ],
            [
                'email' => 'caleb.brooks@example.com', 'display_name' => 'Caleb Brooks', 'dob' => '1997-10-09', 'gender' => 'Man',
                'city' => 'Austin', 'country' => 'United States', 'languages' => ['Malayalam', 'English', 'Spanish'],
                'education' => 'Trade / vocational', 'occupation' => 'Working professional', 'job' => 'Chef',
                'bio' => 'Breakfast tacos, live sets, and trail mornings. I am dating with intention and I still believe in a great first coffee.',
                'interests' => ['Cooking', 'Music', 'Hiking', 'Pets', 'Food'], 'verified' => true, 'online' => true,
                'compatibility' => 83, 'why' => 'Food and music are common ground, and your connection preferences are compatible.',
                'connection_type' => 'Dating', 'distance_km' => 14, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1539571696357-5a69c17a67c6'), $this->img('photo-1500648767791-00dcc994a43e'), $this->img('photo-1488161628813-04466f872be2')],
            ],
            [
                'email' => 'maya.fernandez@example.com', 'display_name' => 'Maya Fernandez', 'dob' => '1996-09-04', 'gender' => 'Woman',
                'city' => 'Buenos Aires', 'country' => 'Argentina', 'languages' => ['Spanish', 'English', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Working professional', 'marital_status' => 'Single', 'job' => 'UX researcher',
                'bio' => 'I interview people for a living and still get shy on first dates. Tango nights, bookstores, and mates who text back.',
                'interests' => ['Design', 'Dance', 'Reading', 'Coffee', 'Travel'], 'verified' => true, 'online' => true,
                'compatibility' => 89, 'why' => 'Shared curiosity, design interests, and a preference for warm conversation over small talk.',
                'connection_type' => 'Dating', 'distance_km' => 12, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1487412720507-e7ab37603c6f'), $this->img('photo-1438761681033-6461ffad8d80'), $this->img('photo-1534528741775-53994a69daeb')],
            ],
            [
                'email' => 'arjun.mehta@example.com', 'display_name' => 'Arjun Mehta', 'dob' => '1993-01-28', 'gender' => 'Man',
                'city' => 'Kochi', 'country' => 'India', 'state' => 'Kerala', 'district' => 'Ernakulam',
                'languages' => ['Malayalam', 'English', 'Hindi'],
                'education' => "Master's", 'occupation' => 'Working professional', 'job' => 'Product manager',
                'bio' => 'Backwaters on weekends, startup chaos on weekdays. Looking for someone grounded who still says yes to last-minute plans.',
                'interests' => ['Travel', 'Coffee', 'Fitness', 'Movies', 'Food'], 'verified' => true, 'online' => true,
                'compatibility' => 87, 'why' => 'Shared languages, similar age band, and a mutual interest in intentional dating.',
                'connection_type' => 'Meaningful relationship', 'distance_km' => 8, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1519085360753-af0119f7cbe7'), $this->img('photo-1507003211169-0a1dd7228f2d'), $this->img('photo-1463453091185-61582044d556')],
            ],
            [
                'email' => 'isla.thompson@example.com', 'display_name' => 'Isla Thompson', 'dob' => '1998-11-15', 'gender' => 'Woman',
                'city' => 'Melbourne', 'country' => 'Australia', 'languages' => ['English', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Freelancer', 'marital_status' => 'Single', 'job' => 'Illustrator',
                'bio' => 'Sketchbooks, laneway coffee, and dogs at the park. I want friendship that can grow without pressure.',
                'interests' => ['Art', 'Pets', 'Coffee', 'Hiking', 'Photography'], 'verified' => true, 'online' => false,
                'compatibility' => 86, 'why' => 'Art and outdoor time overlap, and you both welcome starting as friends.',
                'connection_type' => 'Friendship', 'distance_km' => 16, 'last_active' => 'Active today',
                'photos' => [$this->img('photo-1524504388940-b1c1722653e1'), $this->img('photo-1502823403499-6ccfcf4fb453'), $this->img('photo-1517841905240-472988babdf9')],
            ],
            [
                'email' => 'daniel.kim@example.com', 'display_name' => 'Daniel Kim', 'dob' => '1995-05-07', 'gender' => 'Man',
                'city' => 'Seoul', 'country' => 'South Korea', 'languages' => ['Korean', 'English', 'Malayalam'],
                'education' => "Master's", 'occupation' => 'Working professional', 'job' => 'Data analyst',
                'bio' => 'Numbers by day, vinyl and ramen by night. Looking for someone kind who likes city walks and honest conversation.',
                'interests' => ['Music', 'Food', 'Travel', 'Fitness', 'Movies'], 'verified' => true, 'online' => false,
                'compatibility' => 84, 'why' => 'Food, music, and a calm dating pace line up well.',
                'connection_type' => 'Dating', 'distance_km' => 22, 'last_active' => 'Active yesterday',
                'photos' => [$this->img('photo-1492562080023-ab3db95bfbce'), $this->img('photo-1500648767791-00dcc994a43e'), $this->img('photo-1506794778202-cad84cf45f1d')],
            ],
            [
                'email' => 'zara.hassan@example.com', 'display_name' => 'Zara Hassan', 'dob' => '1994-07-30', 'gender' => 'Woman',
                'city' => 'Cairo', 'country' => 'Egypt', 'languages' => ['Arabic', 'English', 'Malayalam'],
                'education' => "Master's", 'occupation' => 'Working professional', 'marital_status' => 'Single', 'job' => 'Journalist',
                'bio' => 'I chase stories and quiet cafes. Hoping for someone curious, respectful, and happy to share a long dinner.',
                'interests' => ['Reading', 'Travel', 'Coffee', 'Photography', 'Volunteering'], 'verified' => true, 'online' => true,
                'compatibility' => 88, 'why' => 'Reading, travel, and a preference for thoughtful conversation match closely.',
                'connection_type' => 'Meaningful relationship', 'distance_km' => 19, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1531123897727-8f129e168987'), $this->img('photo-1544005313-94ddf0286df2'), $this->img('photo-1520813792240-56fc4a3765a7')],
            ],
            [
                'email' => 'lucas.nguyen@example.com', 'display_name' => 'Lucas Nguyen', 'dob' => '1991-12-18', 'gender' => 'Man',
                'city' => 'Ho Chi Minh City', 'country' => 'Vietnam', 'languages' => ['Vietnamese', 'English', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Business owner', 'job' => 'Cafe owner',
                'bio' => 'I roast coffee and host open-mic nights. Looking for someone warm who likes simple plans done well.',
                'interests' => ['Coffee', 'Music', 'Food', 'Travel', 'Art'], 'verified' => false, 'online' => true,
                'compatibility' => 81, 'why' => 'Coffee culture and creative evenings are shared ground.',
                'connection_type' => 'Open to connections', 'distance_km' => 27, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1531384441138-2736e62e0919'), $this->img('photo-1488161628813-04466f872be2'), $this->img('photo-1521119989659-a83eee488004')],
            ],
            [
                'email' => 'nina.kowalski@example.com', 'display_name' => 'Nina Kowalski', 'dob' => '1999-04-11', 'gender' => 'Woman',
                'city' => 'Warsaw', 'country' => 'Poland', 'languages' => ['Polish', 'English', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Working professional', 'marital_status' => 'Single', 'job' => 'Physical therapist',
                'bio' => 'Clinic days, lake runs, and homemade pierogi. I value kindness, humor, and people who show up.',
                'interests' => ['Fitness', 'Cooking', 'Hiking', 'Pets', 'Travel'], 'verified' => true, 'online' => false,
                'compatibility' => 85, 'why' => 'Active weekends and a similar wish for something steady.',
                'connection_type' => 'Dating', 'distance_km' => 13, 'last_active' => 'Active 4 hours ago',
                'photos' => [$this->img('photo-1488426862026-3ee34a7d66df'), $this->img('photo-1494790108377-be9c29b29330'), $this->img('photo-1479936343636-73cdc5aae0c3')],
            ],
            [
                'email' => 'ethan.cole@example.com', 'display_name' => 'Ethan Cole', 'dob' => '1998-08-25', 'gender' => 'Man',
                'city' => 'Cape Town', 'country' => 'South Africa', 'languages' => ['English', 'Afrikaans', 'Malayalam'],
                'education' => "Bachelor's", 'occupation' => 'Freelancer', 'job' => 'Videographer',
                'bio' => 'Sunrise shoots and late edits. I want someone adventurous who still likes a quiet Sunday.',
                'interests' => ['Photography', 'Travel', 'Hiking', 'Music', 'Coffee'], 'verified' => true, 'online' => true,
                'compatibility' => 82, 'why' => 'Travel and creative work overlap, with room for both adventure and rest.',
                'connection_type' => 'Open to connections', 'distance_km' => 21, 'last_active' => 'Online now',
                'photos' => [$this->img('photo-1504257432389-52343af06ae3'), $this->img('photo-1539571696357-5a69c17a67c6'), $this->img('photo-1519085360753-af0119f7cbe7')],
            ],
        ];

        $created = [];
        foreach ($profiles as $p) {
            $created[] = User::updateOrCreate(
                ['email' => $p['email']],
                array_merge($p, [
                    'name' => $p['display_name'],
                    'email_verified_at' => now(),
                    'registration_complete' => true,
                    'is_demo' => true,
                    'terms_accepted' => true,
                    'selfie_status' => 'Verified',
                    'mask_on' => true,
                    'chat_enabled' => true,
                    'voice_enabled' => true,
                    'video_enabled' => true,
                    'age_min' => 24,
                    'age_max' => 40,
                    'distance' => 80,
                    'pref_languages' => ['Malayalam', 'English'],
                    'pref_education' => 'Any',
                    'pref_marital' => 'Any',
                ])
            );
        }

        $alex = User::updateOrCreate(
            ['email' => 'alex.rivera@example.com'],
            [
                'name' => 'Alex Rivera',
                'display_name' => 'Alex Rivera',
                'phone_code' => '+91',
                'phone' => '9876543210',
                'dob' => '1996-04-18',
                'gender' => 'Man',
                'country' => 'India',
                'city' => 'Mumbai',
                'state' => 'Maharashtra',
                'district' => 'Mumbai',
                'languages' => ['Malayalam', 'English', 'Hindi'],
                'education' => "Master's",
                'occupation' => 'Working professional',
                'bio' => 'Brand strategist who likes long dinners, test cricket, and people who mean what they say.',
                'interests' => ['Travel', 'Coffee', 'Music', 'Cooking', 'Design'],
                'age_min' => 24,
                'age_max' => 36,
                'distance' => 50,
                'pref_languages' => ['English', 'Hindi'],
                'pref_education' => 'Any',
                'connection_type' => 'Open to connections',
                'chat_enabled' => true,
                'voice_enabled' => true,
                'photos' => [
                    $this->img('photo-1500648767791-00dcc994a43e', 800),
                    $this->img('photo-1507003211169-0a1dd7228f2d', 800),
                    $this->img('photo-1492562080023-ab3db95bfbce', 800),
                ],
                'selfie_status' => 'Verified',
                'mask_on' => true,
                'terms_accepted' => true,
                'verified' => true,
                'online' => true,
                'registration_complete' => true,
                'is_demo' => true,
                'email_verified_at' => now(),
                'distance_km' => 5,
                'compatibility' => 80,
                'last_active' => 'Online now',
            ]
        );

        $julian = $created[3];
        $priya = $created[6];
        $elias = $created[7];

        $c1 = Conversation::firstOrCreate(
            ['user_one_id' => min($alex->id, $julian->id), 'user_two_id' => max($alex->id, $julian->id)],
            ['last_message_at' => now()]
        );
        if ($c1->messages()->count() === 0) {
            Message::insert([
                ['conversation_id' => $c1->id, 'sender_id' => $julian->id, 'body' => 'That live set in Camden was loud in the best way.', 'is_read' => true, 'created_at' => now()->subDay(), 'updated_at' => now()->subDay()],
                ['conversation_id' => $c1->id, 'sender_id' => $alex->id, 'body' => 'I am still humming the encore. Coffee this week?', 'is_read' => true, 'created_at' => now()->subDay()->addMinutes(8), 'updated_at' => now()->subDay()],
                ['conversation_id' => $c1->id, 'sender_id' => $julian->id, 'body' => "Thursday after 7 works. There is a quiet place near King's Cross.", 'is_read' => false, 'created_at' => now()->subHours(2), 'updated_at' => now()],
            ]);
        }

        $c2 = Conversation::firstOrCreate(
            ['user_one_id' => min($alex->id, $priya->id), 'user_two_id' => max($alex->id, $priya->id)],
            ['last_message_at' => now()->subDays(2)]
        );
        if ($c2->messages()->count() === 0) {
            Message::create(['conversation_id' => $c2->id, 'sender_id' => $priya->id, 'body' => 'Your note about filter coffee made me smile.', 'is_read' => true]);
            Message::create(['conversation_id' => $c2->id, 'sender_id' => $alex->id, 'body' => 'It is a serious subject. Dance class tonight?', 'is_read' => true]);
        }

        $amelia = $created[0];
        $sofia = $created[2];
        $hana = $created[4];
        $lena = collect($created)->firstWhere('email', 'lena.vogt@example.com') ?? $created[8];

        // Likes received by Alex (heart icon)
        foreach ([$amelia, $sofia, $priya, $hana, $lena] as $fan) {
            Like::firstOrCreate([
                'user_id' => $fan->id,
                'target_user_id' => $alex->id,
            ]);
        }

        // Mutual matches (Alex also liked them)
        foreach ([$sofia, $priya, $amelia] as $match) {
            Like::firstOrCreate([
                'user_id' => $alex->id,
                'target_user_id' => $match->id,
            ]);
        }

        // Demo call / video usage for header counts
        TalkUsage::where('user_id', $alex->id)->delete();
        $peers = [$amelia, $sofia, $priya, $julian, $hana];
        foreach (range(0, 5) as $i) {
            $peer = $peers[$i % count($peers)];
            TalkUsage::create([
                'user_id' => $alex->id,
                'peer_id' => $peer->id,
                'kind' => 'audio',
                'status' => 'ended',
                'started_at' => Carbon::now()->subHours($i + 1),
                'ended_at' => Carbon::now()->subHours($i + 1)->addMinutes(3),
                'duration_seconds' => 90 + ($i * 20),
            ]);
        }
        foreach (range(0, 4) as $i) {
            $peer = $peers[$i % count($peers)];
            TalkUsage::create([
                'user_id' => $alex->id,
                'peer_id' => $peer->id,
                'kind' => 'video',
                'status' => 'ended',
                'started_at' => Carbon::now()->subHours($i + 3),
                'ended_at' => Carbon::now()->subHours($i + 3)->addMinutes(4),
                'duration_seconds' => 120 + ($i * 15),
            ]);
        }

        AppNotification::where('user_id', $alex->id)->delete();
        AppNotification::insert([
            ['user_id' => $alex->id, 'type' => 'like', 'title' => 'New like', 'body' => 'Amelia Hart liked your profile.', 'href' => null, 'is_read' => false, 'created_at' => Carbon::now()->subMinutes(12), 'updated_at' => now()],
            ['user_id' => $alex->id, 'type' => 'match', 'title' => 'New match', 'body' => 'You and Sofia Rahman liked each other.', 'href' => null, 'is_read' => false, 'created_at' => Carbon::now()->subHour(), 'updated_at' => now()],
            ['user_id' => $alex->id, 'type' => 'message', 'title' => 'New message', 'body' => 'Julian Okoye sent you a message.', 'href' => null, 'is_read' => false, 'created_at' => Carbon::now()->subHours(2), 'updated_at' => now()],
            ['user_id' => $alex->id, 'type' => 'verification', 'title' => 'Selfie verified', 'body' => 'Your live check is complete.', 'href' => null, 'is_read' => true, 'created_at' => Carbon::now()->subDay(), 'updated_at' => now()],
        ]);
    }
}
