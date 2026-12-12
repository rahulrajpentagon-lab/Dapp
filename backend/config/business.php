<?php

return [
    'operator' => env('BUSINESS_OPERATOR', 'NV Developers'),
    'entity_type' => env('BUSINESS_ENTITY_TYPE'),
    'contact_name' => env('BUSINESS_CONTACT_NAME', 'Rahul'),
    'grievance_name' => env('BUSINESS_GRIEVANCE_NAME', 'Rahul'),
    'address' => env('BUSINESS_ADDRESS', 'Ixoya, ixoya building, Vennala High School Rd, Arakkakadavu, Vennala, Kochi, Kerala 682028, India'),
    'support_email' => env('SUPPORT_EMAIL', 'info@ixoya.com'),
    'phone' => env('BUSINESS_PHONE'),
    'support_hours' => env('BUSINESS_SUPPORT_HOURS'),
    'refund_review_days' => env('BUSINESS_REFUND_REVIEW_DAYS'),
    'refund_initiation_days' => env('BUSINESS_REFUND_INITIATION_DAYS'),
    'withdrawal_review_days' => env('BUSINESS_WITHDRAWAL_REVIEW_DAYS'),
];
