-- =============================================================================
-- File: supabase/seed.sql
-- Kya Kam Hai (Job): ArenaX Initial Seed Configuration (Safe Default CMS Configuration Only) Note: Does NOT seed fake production players or fake login credentials.
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Core schema helpers/seed
-- Logic: DDL constraints & policies
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Initial Seed Configuration (Safe Default CMS Configuration Only)
-- Note: Does NOT seed fake production players or fake login credentials.

INSERT INTO public.site_settings (
  singleton_key,
  site_name,
  logo_url,
  favicon_url,
  theme_config,
  homepage_config,
  footer_config,
  contact_config,
  social_config
)
VALUES (
  'default',
  'ArenaX',
  '/logo/arenax-logo.svg',
  '/icons/favicon.svg',
  '{
    "primaryColor": "#00D2FF",
    "secondaryColor": "#8B5CF6",
    "accentColor": "#22D3EE",
    "backgroundColor": "#060913",
    "surfaceColor": "#0F172A",
    "typography": "inter-rajdhani",
    "buttonStyle": "sharp-glow",
    "borderRadius": "12px",
    "cardStyle": "glass"
  }'::jsonb,
  '{
    "hero": {
      "badgeEn": "FREE FIRE CUSTOM TOURNAMENTS • SEASON 1",
      "badgeHi": "फ्री फायर कस्टम टूर्नामेंट • सीज़न 1",
      "headingEn": "Compete. Dominate. Become a Legend.",
      "headingHi": "मुकाबला करें। दबदबा बनाएं। लेजेंड बनें।",
      "descriptionEn": "ArenaX is your competitive Free Fire custom tournament arena. Form your squad, lock your slots, receive secure room credentials, and climb verified leaderboards.",
      "descriptionHi": "ArenaX आपका प्रतिस्पर्धी फ्री फायर कस्टम टूर्नामेंट अरीना है। अपनी स्क्वाड बनाएं, स्लॉट बुक करें, सुरक्षित रूम विवरण पाएं और सत्यापित लीडरबोर्ड पर शीर्ष पर पहुंचें।",
      "primaryCtaEn": "Register Now",
      "primaryCtaHi": "अभी पंजीकरण करें",
      "secondaryCtaEn": "Explore Tournaments",
      "secondaryCtaHi": "टूर्नामेंट देखें",
      "backgroundImage": "/images/hero-arena.svg"
    },
    "sections": [
      { "id": "hero", "visible": true, "order": 1 },
      { "id": "stats", "visible": true, "order": 2 },
      { "id": "registration_open", "visible": true, "order": 3 },
      { "id": "live_matches", "visible": true, "order": 4 },
      { "id": "upcoming", "visible": true, "order": 5 },
      { "id": "featured", "visible": true, "order": 6 },
      { "id": "top_players", "visible": true, "order": 7 },
      { "id": "champions", "visible": true, "order": 8 },
      { "id": "how_it_works", "visible": true, "order": 9 },
      { "id": "announcements", "visible": true, "order": 10 },
      { "id": "faq", "visible": true, "order": 11 },
      { "id": "contact", "visible": true, "order": 12 }
    ],
    "faqs": [
      {
        "questionEn": "Is there any entry fee to participate in ArenaX tournaments?",
        "questionHi": "क्या ArenaX टूर्नामेंट में भाग लेने के लिए कोई प्रवेश शुल्क है?",
        "answerEn": "No. Version 1 tournaments on ArenaX are 100% free to enter. We do not collect payments, deposits, or operate wallets.",
        "answerHi": "नहीं। ArenaX के वर्जन 1 टूर्नामेंट में प्रवेश 100% निःशुल्क है। हम कोई भुगतान या जमा राशि एकत्र नहीं करते।"
      },
      {
        "questionEn": "When and where do we receive Custom Room ID and Password?",
        "questionHi": "हमें कस्टम रूम आईडी और पासवर्ड कब और कहाँ मिलेंगे?",
        "answerEn": "Room credentials are securely released in your Player Dashboard at the admin-configured release time before match start, exclusively to approved participants.",
        "answerHi": "रूम विवरण मैच शुरू होने से पहले एडमिन द्वारा निर्धारित समय पर केवल स्वीकृत खिलाड़ियों के प्लेयर डैशबोर्ड में सुरक्षित रूप से दिखाए जाते हैं।"
      },
      {
        "questionEn": "Can I switch teams after submitting tournament registration?",
        "questionHi": "क्या मैं टूर्नामेंट पंजीकरण जमा करने के बाद टीम बदल सकता हूँ?",
        "answerEn": "Players can only join one team per tournament, and lineups lock once registration is submitted or after the roster-lock deadline.",
        "answerHi": "खिलाड़ी प्रति टूर्नामेंट केवल एक टीम में शामिल हो सकते हैं, और पंजीकरण जमा होने या रोस्टर-लॉक समय सीमा के बाद लाइनअप लॉक हो जाता है।"
      }
    ]
  }'::jsonb,
  '{
    "taglineEn": "Compete. Dominate. Become a Legend.",
    "taglineHi": "मुकाबला करें। दबदबा बनाएं। लेजेंड बनें।",
    "disclaimerEn": "ArenaX is an independent community tournament platform and is not affiliated with, endorsed, or sponsored by Garena or Free Fire.",
    "disclaimerHi": "ArenaX एक स्वतंत्र कम्युनिटी टूर्नामेंट प्लेटफॉर्म है और यह Garena या Free Fire से संबद्ध या प्रायोजित नहीं है।"
  }'::jsonb,
  '{
    "supportEmail": "support@arenax.gg",
    "grievanceOfficer": "ArenaX Fair Play & Grievance Desk",
    "grievanceEmail": "grievance@arenax.gg",
    "responseHours": "24-48 hours"
  }'::jsonb,
  '{
    "discord": "https://discord.gg/arenax",
    "youtube": "https://youtube.com/@arenax",
    "instagram": "https://instagram.com/arenax",
    "x": "https://x.com/arenax"
  }'::jsonb
)
ON CONFLICT (singleton_key) DO NOTHING;
