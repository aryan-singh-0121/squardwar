import type { SiteSettings } from '@/types/database';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  site_name: 'Squad War',
  logo_url: '/logo/arenax-logo.svg',
  favicon_url: '/icons/favicon.svg',
  theme_config: {
    primaryColor: '#FF7A00',
    secondaryColor: '#FFB800',
    accentColor: '#FF2E4C',
    backgroundColor: '#08090F',
    surfaceColor: '#131622',
    textColor: '#F8FAFC',
    mutedColor: '#94A3B8',
    typography: 'inter-rajdhani',
    fontScale: 'standard',
    buttonStyle: 'sharp-glow',
    borderRadius: '10px',
    cardStyle: 'glass',
    glowIntensity: 'esports',
    showGridPattern: false,
  },
  homepage_config: {
    showTicker: true,
    tickerTextEn: 'SEASON 1 CUSTOM LOBBIES OPEN • FREE & TOKEN-ENTRY ROOMS • VERIFIED FF UID SECURITY',
    tickerTextHi: 'सीज़न 1 कस्टम लॉबी खुली है • फ्री और टोकन-एंट्री रूम • सत्यापित FF UID सुरक्षा',
    heroLayout: 'split-spotlight',
    featuredTournamentSlug: '',
    maintenance: {
      enabled: false,
      titleEn: 'Squad War Arena Under Maintenance',
      titleHi: 'Squad War एरिना मेंटेनेंस पर है',
      messageEn:
        'We are upgrading custom room servers, anti-cheat checks, and leaderboard speed. Your tokens, wallet, and match registrations are 100% safe.',
      messageHi:
        'हम कस्टम रूम सर्वर, एंटी-चीट सुरक्षा और वेबसाइट स्पीड को अपग्रेड कर रहे हैं। आपके सभी टोकन, वॉलेट और रजिस्ट्रेशन 100% सुरक्षित हैं।',
      etaText: 'Back online shortly',
    },
    hero: {
      badgeEn: 'FREE FIRE CUSTOM TOURNAMENTS • SEASON 1',
      badgeHi: 'फ्री फायर कस्टम टूर्नामेंट • सीज़न 1',
      headingEn: 'Free Fire Custom Tournaments — Compete. Dominate.',
      headingHi: 'फ्री फायर कस्टम टूर्नामेंट — खेलें और जीतें',
      descriptionEn:
        'Squad War is your competitive Free Fire custom tournament arena. Form your squad, lock your slots atomically, receive encrypted room credentials before drop time, and climb verified leaderboards.',
      descriptionHi:
        'Squad War आपका प्रतिस्पर्धी फ्री फायर कस्टम टूर्नामेंट अरीना है। अपनी स्क्वाड बनाएं, स्लॉट बुक करें, सुरक्षित रूम विवरण पाएं और सत्यापित लीडरबोर्ड पर शीर्ष पर पहुंचें।',
      primaryCtaEn: 'Register Now',
      primaryCtaHi: 'अभी पंजीकरण करें',
      primaryCtaHref: '/register',
      secondaryCtaEn: 'Explore Tournaments',
      secondaryCtaHi: 'टूर्नामेंट देखें',
      secondaryCtaHref: '/tournaments',
      backgroundImage: '/images/hero-arena-bg.webp',
    },
    sections: [
      { id: 'hero', visible: true, order: 1 },
      { id: 'stats', visible: true, order: 2 },
      { id: 'registration_open', visible: true, order: 3 },
      { id: 'live_matches', visible: true, order: 4 },
      { id: 'upcoming', visible: true, order: 5 },
      { id: 'featured', visible: true, order: 6 },
      { id: 'top_players', visible: true, order: 7 },
      { id: 'champions', visible: true, order: 8 },
      { id: 'how_it_works', visible: true, order: 9 },
      { id: 'announcements', visible: true, order: 10 },
      { id: 'faq', visible: true, order: 11 },
      { id: 'contact', visible: true, order: 12 },
    ],
    steps: [
      {
        titleEn: 'Create Verified Profile',
        titleHi: 'सत्यापित प्रोफ़ाइल बनाएं',
        descEn: 'Sign in with Email or +91 Mobile OTP and link your Free Fire UID & in-game nickname.',
        descHi: 'ईमेल या +91 मोबाइल OTP से साइन इन करें और अपना Free Fire UID व निकनेम जोड़ें।',
      },
      {
        titleEn: 'Build Solo, Duo or Squad',
        titleHi: 'सोलो, डुओ या स्क्वाड बनाएं',
        descEn: 'Assemble verified teammates. Strictly one roster per player per tournament.',
        descHi: 'सत्यापित साथियों के साथ टीम बनाएं। प्रति टूर्नामेंट प्रति खिलाड़ी एक टीम।',
      },
      {
        titleEn: 'Lock Slot & Join Room',
        titleHi: 'स्लॉट बुक करें और रूम जॉइन करें',
        descEn: 'Reserve your slot atomically and unlock private Room ID & Password before drop time.',
        descHi: 'पंजीकरण जमा करें और मैच से पहले सुरक्षित रूम आईडी व पासवर्ड प्राप्त करें।',
      },
      {
        titleEn: 'Climb Verified Standings',
        titleHi: 'लीडरबोर्ड पर चढ़ें',
        descEn: 'Admins verify kills and placements with immutable audit logs and dispute protection.',
        descHi: 'एडमिन ऑडिट लॉग और विवाद सुरक्षा के साथ किल और प्लेसमेंट सत्यापित करते हैं।',
      },
    ],
    faqs: [
      {
        questionEn: 'Are tournaments Free Entry or Token-Entry on Squad War?',
        questionHi: 'क्या Squad War टूर्नामेंट फ्री एंट्री हैं या टोकन एंट्री?',
        answerEn:
          'Squad War hosts both Free-Entry lobbies (0 Tokens) and Token-Entry lobbies (clearly labeled per match card, e.g., 20–100 Tokens). Invite-link referrers earn 5% AR (max 100 AR) when an invited new account completes its first Add Money deposit.',
        answerHi:
          'Squad War पर फ्री-एंट्री (0 टोकन) और टोकन-एंट्री (जैसे 20–100 टोकन, हर कार्ड पर स्पष्ट) दोनों प्रकार की लॉबी होती हैं। रेफरल लिंक से जुड़े नए खाते के पहले Add Money डिपॉजिट पर रेफरर को 5% AR (अधिकतम 100 AR) बोनस मिलता है।',
      },
      {
        questionEn: 'What is the difference between A Tokens and AR Tokens?',
        questionHi: 'A टोकन और AR टोकन में क्या अंतर है?',
        answerEn:
          'AR Tokens are play-only promotional & referral tokens usable for tournament entry (never withdrawable as cash). A Tokens are tournament reward & wallet balance tokens tracked in your ledger; real ₹ deposits and withdrawals remain disabled unless licensed payment gateways are activated.',
        answerHi:
          'AR टोकन केवल खेलने के लिए बोनस व रेफरल टोकन हैं (निकासी योग्य नहीं)। A टोकन टूर्नामेंट पुरस्कार और वॉलेट बैलेंस टोकन हैं; वास्तविक ₹ जमा और निकासी लाइसेंस प्राप्त पेमेंट गेटवे सक्रिय होने तक बंद रहेंगे।',
      },
      {
        questionEn: 'When and where do we receive Custom Room ID and Password?',
        questionHi: 'हमें कस्टम रूम आईडी और पासवर्ड कब और कहाँ मिलेंगे?',
        answerEn:
          'Room credentials are securely released in your Player Dashboard at the admin-configured release time before match start, exclusively to approved participants.',
        answerHi:
          'रूम विवरण मैच शुरू होने से पहले एडमिन द्वारा निर्धारित समय पर केवल स्वीकृत खिलाड़ियों के प्लेयर डैशबोर्ड में सुरक्षित रूप से दिखाए जाते हैं।',
      },
      {
        questionEn: 'Can I switch teams after submitting tournament registration?',
        questionHi: 'क्या मैं टूर्नामेंट पंजीकरण जमा करने के बाद टीम बदल सकता हूँ?',
        answerEn:
          'Players can only join one team per tournament, and lineups lock once registration is submitted or after the roster-lock deadline.',
        answerHi:
          'खिलाड़ी प्रति टूर्नामेंट केवल एक टीम में शामिल हो सकते हैं, और पंजीकरण जमा होने या रोस्टर-लॉक समय सीमा के बाद लाइनअप लॉक हो जाता है।',
      },
    ],
  },
  footer_config: {
    taglineEn: 'Free Fire Custom Tournaments — Compete. Dominate.',
    taglineHi: 'फ्री फायर कस्टम टूर्नामेंट — खेलें और जीतें',
    disclaimerEn:
      'Squad War is an independent community tournament platform and is not affiliated with, endorsed, or sponsored by Garena or Free Fire.',
    disclaimerHi:
      'Squad War एक स्वतंत्र कम्युनिटी टूर्नामेंट प्लेटफॉर्म है और यह Garena या Free Fire से संबद्ध या प्रायोजित नहीं है।',
    freeNoticeEn:
      'Squad War uses a Dual-Token Economy (A Tokens & play-only AR Tokens). Real ₹ deposits and INR withdrawals stay disabled until a licensed payment provider and refund/compliance rules are active.',
    freeNoticeHi:
      'Squad War ड्यूल-टोकन सिस्टम (A टोकन और केवल-खेलने योग्य AR टोकन) का उपयोग करता है। लाइसेंस प्राप्त पेमेंट प्रोवाइडर और रिफंड/अनुपालन नियम सक्रिय होने तक वास्तविक ₹ जमा और निकासी बंद रहेंगे।',
  },
  contact_config: {
    supportEmail: 'squardsupport@gmail.com',
    grievanceOfficer: 'Squad War Fair Play & Grievance Desk',
    grievanceEmail: 'squardsupport@gmail.com',
    responseHours: '24-48 hours',
  },
  social_config: {
    discord: 'https://discord.gg/squadwar',
    youtube: 'https://youtube.com/@squadwar',
    instagram: 'https://instagram.com/squadwar',
    x: 'https://x.com/squadwar',
    telegram: '',
  },
};
