import React, { createContext, useContext, useState, useEffect } from 'react';
import { safeStorage } from './storage';
import { apiFetch } from './socialSync';
import {
  LanguageCode,
  SupportedLanguage,
  SUPPORTED_LANGUAGES,
  POPULAR_LANGUAGE_CODES,
  RTL_LANGUAGE_CODES,
} from './languages';
import { TRANSLATIONS } from './translations';
import { EXTENDED_TRANSLATIONS } from './translationsExtended';
import {
  NEW_LANGUAGE_TRANSLATIONS,
  SUPPLEMENTAL_CORE_KEYS,
} from './translationsNewLangs';
import { GAP_FILL_TRANSLATIONS } from './translationsGapFill';
import { ACTION_AUDIT_TRANSLATIONS } from './translationsActions';
import { MESSAGES_AUDIT_TRANSLATIONS } from './translationsMessages';
import { COMPLETE_TRANSLATIONS_PART1 } from './translationsCompletePart1';
import { COMPLETE_TRANSLATIONS_PART2 } from './translationsCompletePart2';
import { COMPLETE_TRANSLATIONS_GAME } from './translationsCompleteGame';
import { ADDITIONAL_COMPLETE_TRANSLATIONS } from './translationsAdditionalComplete';

export type { LanguageCode, SupportedLanguage };
export { SUPPORTED_LANGUAGES, POPULAR_LANGUAGE_CODES, RTL_LANGUAGE_CODES };

const ADDITIONAL_UI_TRANSLATIONS: Partial<Record<LanguageCode, Record<string, string>>> = {
  en: {
    ...TRANSLATIONS.en,
    // Navigation
    nav_home: 'Home',
    nav_messages: 'Messages',
    nav_create: 'Create',
    nav_discover: 'Discover',
    nav_profile: 'Profile',

    // Feed
    feed_for_you: 'For You',
    feed_following: 'Subscriptions',
    feed_trending: 'Trending',
    stories: 'Stories',
    add_story: 'Your Story',
    follow: 'Subscribe',
    following: 'Subscribed',
    suggested_for_you: 'Suggested for you',
    like: 'Like',
    comment: 'Comment',
    share: 'Share',
    save: 'Save',
    repost: 'Repost',
    views: 'views',
    likes: 'likes',
    comments: 'comments',
    shares: 'shares',
    write_comment: 'Add a comment...',
    post_comment: 'Post',
    view_all_comments: 'View all comments',
    no_comments_yet: 'No comments yet. Be the first to comment!',
    poll_vote: 'Vote',
    poll_votes: 'votes',
    poll_ended: 'Poll ended',

    // Reactions
    reaction_like: 'Like',
    reaction_love: 'Love',
    reaction_funny: 'Funny',
    reaction_fire: 'Fire',
    reaction_wow: 'Wow',
    reaction_sad: 'Sad',

    // Create
    create_title: 'Create Content',
    create_post: 'Post',
    create_story: 'Story',
    create_video: 'Short Video',
    create_poll: 'Poll',
    create_link: 'Link',
    create_draft: 'Drafts',
    whats_on_your_mind: "What's happening?",
    publish: 'Publish',
    add_photos: 'Photos / Video',
    add_location: 'Add Location',
    add_tags: 'Add Tags',
    poll_question: 'Ask a question...',
    poll_option: 'Option',
    add_option: '+ Add option',

    // Discover
    search_placeholder: 'Search people, hashtags, topics...',
    recent_searches: 'Recent searches',
    clear_all: 'Clear all',
    trending_topics: 'Trending Topics',
    top_creators: 'Popular Creators',
    trending_hashtags: 'Trending Hashtags',
    photos: 'Photos',
    videos: 'Videos',
    people: 'People',
    topics: 'Topics',

    // Messages
    messages_title: 'Messages',
    chats: 'Chats',
    groups: 'Groups',
    search_messages: 'Search messages or people...',
    online_now: 'Online',
    offline: 'Offline',
    type_a_message: 'Type a message...',
    voice_recording: 'Recording voice...',
    translate: 'Translate',
    show_original: 'Show original',
    show_translation: 'Show translation',
    reply: 'Reply',
    copy: 'Copy',
    pin: 'Pin',
    edit: 'Edit',
    delete: 'Delete',
    report: 'Report',

    // Profile
    posts_tab: 'Posts',
    media_tab: 'Media',
    reposts_tab: 'Reposts',
    saved_tab: 'Saved',
    tagged_tab: 'Tagged',
    edit_profile: 'Edit Profile',
    share_profile: 'Share Profile',
    followers: 'Subscribers',
    subscriptions: 'Subscriptions',
    unsubscribe: 'Unsubscribe',
    posts: 'Posts',
    highlights: 'Highlights',
    new_highlight: 'New',
    no_posts_yet: 'No posts published yet.',
    no_saved_yet: 'No saved posts found.',

    // Settings (Wall reference style)
    settings_title: 'Settings',
    restore_avatar: 'Restore avatar',
    name: 'Name',
    surname: 'Surname',
    bio: 'Bio',
    bio_placeholder: 'Tell about yourself',
    links: 'Links',
    add_links: 'Add links',
    settings_tips: 'Tips & Creator Rewards',
    settings_language: 'Language',
    settings_content_notifications: 'Content & notifications',
    settings_appearance: 'Appearance',
    settings_privacy_security: 'Privacy & security',
    settings_wallet: 'Wallet & Payments',
    settings_help: 'Help center',
    settings_download_data: 'Download your data',
    settings_deactivate: 'Deactivate account',
    settings_delete: 'Delete account permanently',
    settings_about: 'About enmmoe',
    dark_mode: 'Dark Mode',
    light_mode: 'Light Mode',
    system_mode: 'System Mode',
    active_sessions: 'Active Sessions',
    two_factor_auth: 'Two-Factor Authentication',
    blocked_accounts: 'Blocked Accounts',
    logout: 'Log Out',
    save_changes: 'Save Changes',
    cancel: 'Cancel',

    // Notifications
    notifications_title: 'Notifications',
    all_notifs: 'All',
    mentions_notifs: 'Mentions',
    likes_notifs: 'Likes',
    comments_notifs: 'Comments',
    follows_notifs: 'Subscriptions',
    mark_all_read: 'Mark all as read',
    no_notifications: 'No notifications yet.',
  },
  am: {
    nav_home: 'መነሻ',
    nav_messages: 'መልዕክቶች',
    nav_create: 'ፍጠር',
    nav_discover: 'አስስ',
    nav_profile: 'መገለጫ',
    feed_for_you: 'ለእርስዎ',
    feed_following: 'ምዝገባዎች',
    feed_trending: 'ወቅታዊ',
    stories: 'ታሪኮች',
    add_story: 'የእርስዎ ታሪክ',
    follow: 'ሰብስክራይብ አድርግ',
    following: 'ሰብስክራይብ ተደርጓል',
    suggested_for_you: 'ለእርስዎ የተጠቆሙ',
    like: 'ውደድ',
    comment: 'አስተያየት',
    share: 'አጋራ',
    save: 'አስቀምጥ',
    repost: 'ድጋሚ አጋራ',
    views: 'ዕይታዎች',
    likes: 'መውደዶች',
    comments: 'አስተያየቶች',
    shares: 'ማጋራቶች',
    write_comment: 'አስተያየት ይጻፉ...',
    post_comment: 'ለጥፍ',
    view_all_comments: 'ሁሉንም አስተያየቶች ይመልከቱ',
    no_comments_yet: 'እስካሁን ምንም አስተያየት የለም።',
    poll_vote: 'ምረጥ',
    poll_votes: 'ድምጾች',
    poll_ended: 'የህዝብ አስተያየት ተጠናቋል',
    reaction_like: 'ውደድ',
    reaction_love: 'ፍቅር',
    reaction_funny: 'አስቂኝ',
    reaction_fire: 'እሳት',
    reaction_wow: 'ድንቅ',
    reaction_sad: 'አሳዛኝ',
    create_title: 'ይዘት ፍጠር',
    create_post: 'ልጥፍ',
    create_story: 'ታሪክ',
    create_video: 'አጭር ቪዲዮ',
    create_poll: 'የድምጽ መስጫ',
    create_link: 'ሊንክ',
    create_draft: 'ረቂቆች',
    whats_on_your_mind: 'ምን አዲስ ነገር አለ?',
    publish: 'አትም',
    add_photos: 'ፎቶዎች / ቪዲዮ',
    add_location: 'አድራሻ አክል',
    add_tags: 'ታጎችን አክል',
    poll_question: 'ጥያቄ ይጠይቁ...',
    poll_option: 'ምርጫ',
    add_option: '+ ተጨማሪ ምርጫ',
    search_placeholder: 'ሰዎችን፣ ሃሽታጎችን፣ ርዕሶችን ይፈልጉ...',
    recent_searches: 'የቅርብ ጊዜ ፍለጋዎች',
    clear_all: 'ሁሉንም አጽዳ',
    trending_topics: 'ወቅታዊ ርዕሶች',
    top_creators: 'ታዋቂ ፈጣሪዎች',
    trending_hashtags: 'ወቅታዊ ሃሽታጎች',
    photos: 'ፎቶዎች',
    videos: 'ቪዲዮዎች',
    people: 'ሰዎች',
    topics: 'ርዕሶች',
    messages_title: 'መልዕክቶች',
    chats: 'ውይይቶች',
    groups: 'ቡድኖች',
    search_messages: 'መልዕክቶችን ፈልግ...',
    online_now: 'መስመር ላይ',
    offline: 'ከመስመር ውጭ',
    type_a_message: 'መልዕክት ይጻፉ...',
    voice_recording: 'ድምፅ በመቅዳት ላይ...',
    translate: 'ተርጉም',
    show_original: 'ዋናውን አሳይ',
    show_translation: 'ትርጉሙን አሳይ',
    reply: 'መልስ',
    copy: 'ቅዳ',
    pin: 'ሰካ',
    edit: 'አስተካክል',
    delete: 'ሰርዝ',
    report: 'ሪፖርት አድርግ',
    posts_tab: 'ልጥፎች',
    media_tab: 'ሚዲያ',
    reposts_tab: 'የተጋሩ',
    saved_tab: 'የተቀመጡ',
    tagged_tab: 'የተጠቀሱ',
    edit_profile: 'መገለጫ አርትዕ',
    share_profile: 'መገለጫ አጋራ',
    followers: 'ተመዝጋቢዎች',
    posts: 'ልጥፎች',
    highlights: 'ዋና ዋናዎች',
    new_highlight: 'አዲስ',
    no_posts_yet: 'ምንም የተለጠፈ ነገር የለም።',
    no_saved_yet: 'የተቀመጠ ልጥፍ የለም።',
    settings_title: 'ቅንብሮች',
    restore_avatar: 'ፎቶ ቀይር',
    name: 'ስም',
    surname: 'የአባት ስም',
    bio: 'ስለ እኔ',
    bio_placeholder: 'ስለራስዎ ይንገሩን',
    links: 'ሊንኮች',
    add_links: 'ሊንክ አክል',
    settings_tips: 'ስጦታዎች እና የፈጣሪ ሽልማቶች',
    settings_language: 'ቋንቋ',
    settings_content_notifications: 'ይዘት እና ማሳወቂያዎች',
    settings_appearance: 'መልክ / ጭብጥ',
    settings_privacy_security: 'ግላዊነት እና ደህንነት',
    settings_wallet: 'ዋሌት እና ክፍያዎች',
    settings_help: 'የእርዳታ ማዕከል',
    settings_download_data: 'መረጃዎን ያውርዱ',
    settings_deactivate: 'መለያን ለጊዜው ዝጋ',
    settings_delete: 'መለያን በቋሚነት ሰርዝ',
    settings_about: 'ስለ enmmoe',
    dark_mode: 'ጨለማ ሁነታ',
    light_mode: 'ብርሃን ሁነታ',
    system_mode: 'የስርዓት ሁነታ',
    active_sessions: 'ገባሪ ክፍለ ጊዜዎች',
    two_factor_auth: 'ባለ ሁለት ደረጃ ማረጋገጫ',
    blocked_accounts: 'የታገዱ መለያዎች',
    logout: 'ውጣ',
    save_changes: 'ለውጦችን አስቀምጥ',
    cancel: 'ይቅር',
    notifications_title: 'ማሳወቂያዎች',
    all_notifs: 'ሁሉም',
    mentions_notifs: 'መጥቀሶች',
    likes_notifs: 'መውደዶች',
    comments_notifs: 'አስተያየቶች',
    follows_notifs: 'ምዝገባዎች',
    mark_all_read: 'ሁሉንም እንደተነበበ ምልክት አድርግ',
    no_notifications: 'ምንም ማሳወቂያ የለም።',
  },
  ar: {
    nav_home: 'الرئيسية',
    nav_messages: 'الرسائل',
    nav_create: 'إنشاء',
    nav_discover: 'استكشاف',
    nav_profile: 'الملف الشخصي',
    feed_for_you: 'لك',
    feed_following: 'الاشتراكات',
    feed_trending: 'الشائع',
    stories: 'القصص',
    add_story: 'قصتك',
    follow: 'اشتراك',
    following: 'مشترك',
    suggested_for_you: 'مقترح لك',
    like: 'إعجاب',
    comment: 'تعليق',
    share: 'مشاركة',
    save: 'حفظ',
    repost: 'إعادة نشر',
    views: 'مشاهدة',
    likes: 'إعجابات',
    comments: 'تعليقات',
    shares: 'مشاركات',
    write_comment: 'أضف تعليقاً...',
    post_comment: 'نشر',
    view_all_comments: 'عرض جميع التعليقات',
    no_comments_yet: 'لا توجد تعليقات بعد. كن أول من يعلق!',
    poll_vote: 'تصويت',
    poll_votes: 'أصوات',
    poll_ended: 'انتهى الاستطلاع',
    reaction_like: 'إعجاب',
    reaction_love: 'حب',
    reaction_funny: 'ضحك',
    reaction_fire: 'نار',
    reaction_wow: 'واو',
    reaction_sad: 'حزن',
    create_title: 'إنشاء محتوى',
    create_post: 'منشور',
    create_story: 'قصة',
    create_video: 'فيديو قصير',
    create_poll: 'استطلاع',
    create_link: 'رابط',
    create_draft: 'مسودات',
    whats_on_your_mind: 'ماذا يدور في ذهنك؟',
    publish: 'نشر',
    add_photos: 'صور / فيديو',
    add_location: 'إضافة موقع',
    add_tags: 'إضافة وسوم',
    poll_question: 'اطرح سؤالاً...',
    poll_option: 'خيار',
    add_option: '+ إضافة خيار',
    search_placeholder: 'ابحث عن أشخاص، وسوم، مواضيع...',
    recent_searches: 'عمليات البحث الأخيرة',
    clear_all: 'مسح الكل',
    trending_topics: 'المواضيع الشائعة',
    top_creators: 'أبرز المبدعين',
    trending_hashtags: 'الوسوم المتداولة',
    photos: 'صور',
    videos: 'فيديوهات',
    people: 'أشخاص',
    topics: 'مواضيع',
    messages_title: 'الرسائل',
    chats: 'المحادثات',
    groups: 'المجموعات',
    search_messages: 'بحث في الرسائل أو الأشخاص...',
    online_now: 'متصل',
    offline: 'غير متصل',
    type_a_message: 'اكتب رسالة...',
    voice_recording: 'جارٍ تسجيل الصوت...',
    translate: 'ترجمة',
    show_original: 'عرض الأصل',
    show_translation: 'عرض الترجمة',
    reply: 'رد',
    copy: 'نسخ',
    pin: 'تثبيت',
    edit: 'تعديل',
    delete: 'حذف',
    report: 'إبلاغ',
    posts_tab: 'المنشورات',
    media_tab: 'الوسائط',
    reposts_tab: 'المعاد نشرها',
    saved_tab: 'المحفوظات',
    tagged_tab: 'الإشارات',
    edit_profile: 'تعديل الملف الشخصي',
    share_profile: 'مشاركة الملف',
    followers: 'المشتركون',
    posts: 'المنشورات',
    highlights: 'القصص المميزة',
    new_highlight: 'جديد',
    no_posts_yet: 'لم يتم نشر أي منشورات بعد.',
    no_saved_yet: 'لا توجد منشورات محفوظة.',
    settings_title: 'الإعدادات',
    restore_avatar: 'تغيير الصورة',
    name: 'الاسم',
    surname: 'اسم العائلة',
    bio: 'النبذة التعريفية',
    bio_placeholder: 'أخبرنا عن نفسك',
    links: 'الروابط',
    add_links: 'إضافة روابط',
    settings_tips: 'الإكراميات ومكافآت المبدعين',
    settings_language: 'اللغة',
    settings_content_notifications: 'المحتوى والإشعارات',
    settings_appearance: 'المظهر',
    settings_privacy_security: 'الخصوصية والأمان',
    settings_wallet: 'المحفظة والمدفوعات',
    settings_help: 'مركز المساعدة',
    settings_download_data: 'تنزيل بياناتك',
    settings_deactivate: 'تعطيل الحساب',
    settings_delete: 'حذف الحساب نهائياً',
    settings_about: 'حول enmmoe',
    dark_mode: 'الوضع الداكن',
    light_mode: 'الوضع الفاتح',
    system_mode: 'وضع النظام',
    active_sessions: 'الجلسات النشطة',
    two_factor_auth: 'المصادقة الثنائية',
    blocked_accounts: 'الحسابات المحظورة',
    logout: 'تسجيل الخروج',
    save_changes: 'حفظ التغييرات',
    cancel: 'إلغاء',
    notifications_title: 'الإشعارات',
    all_notifs: 'الكل',
    mentions_notifs: 'الإشارات',
    likes_notifs: 'الإعجابات',
    comments_notifs: 'التعليقات',
    follows_notifs: 'الاشتراكات',
    mark_all_read: 'تعيين الكل كمقروء',
    no_notifications: 'لا توجد إشعارات بعد.',
  },
  // Fallbacks for other languages
  fr: {
    nav_home: 'Accueil',
    nav_messages: 'Messages',
    nav_create: 'Créer',
    nav_discover: 'Découvrir',
    nav_profile: 'Profil',
    feed_for_you: 'Pour toi',
    feed_following: 'Abonnements',
    feed_trending: 'Tendances',
    stories: 'Stories',
    add_story: 'Votre Story',
    follow: "S'abonner",
    following: 'Abonné',
    suggested_for_you: 'Suggéré pour vous',
    like: 'J’aime',
    comment: 'Commenter',
    share: 'Partager',
    save: 'Enregistrer',
    repost: 'Republier',
    views: 'vues',
    likes: 'j’aime',
    comments: 'commentaires',
    shares: 'partages',
    write_comment: 'Ajouter un commentaire...',
    post_comment: 'Publier',
    view_all_comments: 'Voir tous les commentaires',
    no_comments_yet: 'Aucun commentaire. Soyez le premier !',
    poll_vote: 'Voter',
    poll_votes: 'votes',
    poll_ended: 'Sondage terminé',
    reaction_like: 'J’aime',
    reaction_love: 'Adore',
    reaction_funny: 'Drôle',
    reaction_fire: 'Feu',
    reaction_wow: 'Wouah',
    reaction_sad: 'Triste',
    create_title: 'Créer du contenu',
    create_post: 'Publication',
    create_story: 'Story',
    create_video: 'Vidéo courte',
    create_poll: 'Sondage',
    create_link: 'Lien',
    create_draft: 'Brouillons',
    whats_on_your_mind: 'Quoi de neuf ?',
    publish: 'Publier',
    add_photos: 'Photos / Vidéo',
    add_location: 'Lieu',
    add_tags: 'Hashtags',
    poll_question: 'Posez une question...',
    poll_option: 'Option',
    add_option: '+ Ajouter option',
    search_placeholder: 'Rechercher personnes, tags, sujets...',
    recent_searches: 'Recherches récentes',
    clear_all: 'Effacer tout',
    trending_topics: 'Sujets tendance',
    top_creators: 'Créateurs populaires',
    trending_hashtags: 'Hashtags tendance',
    photos: 'Photos',
    videos: 'Vidéos',
    people: 'Personnes',
    topics: 'Sujets',
    messages_title: 'Messages',
    chats: 'Discussions',
    groups: 'Groupes',
    search_messages: 'Rechercher messages...',
    online_now: 'En ligne',
    offline: 'Hors ligne',
    type_a_message: 'Écrire un message...',
    voice_recording: 'Enregistrement...',
    translate: 'Traduire',
    show_original: 'Voir l’original',
    show_translation: 'Voir la traduction',
    reply: 'Répondre',
    copy: 'Copier',
    pin: 'Épingler',
    edit: 'Modifier',
    delete: 'Supprimer',
    report: 'Signaler',
    posts_tab: 'Publications',
    media_tab: 'Médias',
    reposts_tab: 'Repartages',
    saved_tab: 'Enregistrés',
    tagged_tab: 'Identifiés',
    edit_profile: 'Modifier le profil',
    share_profile: 'Partager le profil',
    followers: 'Abonnés',
    posts: 'Publications',
    highlights: 'À la une',
    new_highlight: 'Nouveau',
    no_posts_yet: 'Aucune publication pour le moment.',
    no_saved_yet: 'Aucune publication enregistrée.',
    settings_title: 'Paramètres',
    restore_avatar: 'Changer la photo',
    name: 'Prénom',
    surname: 'Nom',
    bio: 'Bio',
    bio_placeholder: 'Décrivez-vous',
    links: 'Liens',
    add_links: 'Ajouter des liens',
    settings_tips: 'Pourboires & Récompenses',
    settings_language: 'Langue',
    settings_content_notifications: 'Contenu & notifications',
    settings_appearance: 'Apparence',
    settings_privacy_security: 'Confidentialité & sécurité',
    settings_wallet: 'Portefeuille & Paiements',
    settings_help: 'Centre d’aide',
    settings_download_data: 'Télécharger mes données',
    settings_deactivate: 'Désactiver le compte',
    settings_delete: 'Supprimer définitivement le compte',
    settings_about: 'À propos de enmmoe',
    dark_mode: 'Mode Sombre',
    light_mode: 'Mode Clair',
    system_mode: 'Système',
    active_sessions: 'Sessions actives',
    two_factor_auth: 'Authentification 2FA',
    blocked_accounts: 'Comptes bloqués',
    logout: 'Déconnexion',
    save_changes: 'Enregistrer',
    cancel: 'Annuler',
    notifications_title: 'Notifications',
    all_notifs: 'Toutes',
    mentions_notifs: 'Mentions',
    likes_notifs: 'J’aime',
    comments_notifs: 'Commentaires',
    follows_notifs: 'Abonnements',
    mark_all_read: 'Tout marquer comme lu',
    no_notifications: 'Aucune notification.',
  },
  es: {
    nav_home: 'Inicio',
    nav_messages: 'Mensajes',
    nav_create: 'Crear',
    nav_discover: 'Explorar',
    nav_profile: 'Perfil',
    feed_for_you: 'Para ti',
    feed_following: 'Suscripciones',
    feed_trending: 'Tendencias',
    stories: 'Historias',
    add_story: 'Tu Historia',
    follow: 'Suscribirse',
    following: 'Suscrito',
    suggested_for_you: 'Sugerido para ti',
    like: 'Me gusta',
    comment: 'Comentar',
    share: 'Compartir',
    save: 'Guardar',
    repost: 'Repostear',
    views: 'vistas',
    likes: 'me gusta',
    comments: 'comentarios',
    shares: 'compartidos',
    write_comment: 'Añadir un comentario...',
    post_comment: 'Publicar',
    view_all_comments: 'Ver todos los comentarios',
    no_comments_yet: 'Sin comentarios aún. ¡Sé el primero!',
    poll_vote: 'Votar',
    poll_votes: 'votos',
    poll_ended: 'Encuesta finalizada',
    reaction_like: 'Me gusta',
    reaction_love: 'Me encanta',
    reaction_funny: 'Divertido',
    reaction_fire: 'Fuego',
    reaction_wow: 'Guau',
    reaction_sad: 'Triste',
    create_title: 'Crear contenido',
    create_post: 'Publicación',
    create_story: 'Historia',
    create_video: 'Video corto',
    create_poll: 'Encuesta',
    create_link: 'Enlace',
    create_draft: 'Borradores',
    whats_on_your_mind: '¿Qué está pasando?',
    publish: 'Publicar',
    add_photos: 'Fotos / Video',
    add_location: 'Ubicación',
    add_tags: 'Etiquetas',
    poll_question: 'Haz una pregunta...',
    poll_option: 'Opción',
    add_option: '+ Añadir opción',
    search_placeholder: 'Buscar personas, hashtags, temas...',
    recent_searches: 'Búsquedas recientes',
    clear_all: 'Borrar todo',
    trending_topics: 'Temas destacados',
    top_creators: 'Creadores populares',
    trending_hashtags: 'Hashtags destacados',
    photos: 'Fotos',
    videos: 'Videos',
    people: 'Personas',
    topics: 'Temas',
    messages_title: 'Mensajes',
    chats: 'Chats',
    groups: 'Grupos',
    search_messages: 'Buscar mensajes...',
    online_now: 'En línea',
    offline: 'Desconectado',
    type_a_message: 'Escribe un mensaje...',
    voice_recording: 'Grabando voz...',
    translate: 'Traducir',
    show_original: 'Ver original',
    show_translation: 'Ver traducción',
    reply: 'Responder',
    copy: 'Copiar',
    pin: 'Fijar',
    edit: 'Editar',
    delete: 'Eliminar',
    report: 'Reportar',
    posts_tab: 'Publicaciones',
    media_tab: 'Multimedia',
    reposts_tab: 'Reposts',
    saved_tab: 'Guardados',
    tagged_tab: 'Etiquetado',
    edit_profile: 'Editar perfil',
    share_profile: 'Compartir perfil',
    followers: 'Suscriptores',
    posts: 'Publicaciones',
    highlights: 'Destacados',
    new_highlight: 'Nuevo',
    no_posts_yet: 'No hay publicaciones aún.',
    no_saved_yet: 'No hay publicaciones guardadas.',
    settings_title: 'Ajustes',
    restore_avatar: 'Cambiar foto',
    name: 'Nombre',
    surname: 'Apellido',
    bio: 'Biografía',
    bio_placeholder: 'Cuéntanos sobre ti',
    links: 'Enlaces',
    add_links: 'Añadir enlaces',
    settings_tips: 'Propinas y Recompensas',
    settings_language: 'Idioma',
    settings_content_notifications: 'Contenido y notificaciones',
    settings_appearance: 'Apariencia',
    settings_privacy_security: 'Privacidad y seguridad',
    settings_wallet: 'Billetera y Pagos',
    settings_help: 'Centro de ayuda',
    settings_download_data: 'Descargar tus datos',
    settings_deactivate: 'Desactivar cuenta',
    settings_delete: 'Eliminar cuenta permanentemente',
    settings_about: 'Acerca de enmmoe',
    dark_mode: 'Modo Oscuro',
    light_mode: 'Modo Claro',
    system_mode: 'Modo Sistema',
    active_sessions: 'Sesiones activas',
    two_factor_auth: 'Autenticación en 2 pasos',
    blocked_accounts: 'Cuentas bloqueadas',
    logout: 'Cerrar sesión',
    save_changes: 'Guardar cambios',
    cancel: 'Cancelar',
    notifications_title: 'Notificaciones',
    all_notifs: 'Todas',
    mentions_notifs: 'Menciones',
    likes_notifs: 'Me gusta',
    comments_notifs: 'Comentarios',
    follows_notifs: 'Suscripciones',
    mark_all_read: 'Marcar todo como leído',
    no_notifications: 'Sin notificaciones aún.',
  },
  pt: {
    nav_home: 'Início',
    nav_messages: 'Mensagens',
    nav_create: 'Criar',
    nav_discover: 'Descobrir',
    nav_profile: 'Perfil',
    feed_for_you: 'Para Você',
    feed_following: 'Inscrições',
    feed_trending: 'Em Alta',
    stories: 'Stories',
    add_story: 'Seu Story',
    follow: 'Inscrever-se',
    following: 'Inscrito',
    suggested_for_you: 'Sugerido para você',
    like: 'Curtir',
    comment: 'Comentar',
    share: 'Compartilhar',
    save: 'Salvar',
    repost: 'Republicar',
    views: 'visualizações',
    likes: 'curtidas',
    comments: 'comentários',
    shares: 'compartilhamentos',
    write_comment: 'Adicionar comentário...',
    post_comment: 'Publicar',
    view_all_comments: 'Ver todos os comentários',
    no_comments_yet: 'Nenhum comentário ainda.',
    poll_vote: 'Votar',
    poll_votes: 'votos',
    poll_ended: 'Enquete encerrada',
    reaction_like: 'Curtir',
    reaction_love: 'Amei',
    reaction_funny: 'Engraçado',
    reaction_fire: 'Fogo',
    reaction_wow: 'Uau',
    reaction_sad: 'Triste',
    create_title: 'Criar Conteúdo',
    create_post: 'Publicação',
    create_story: 'Story',
    create_video: 'Vídeo Curto',
    create_poll: 'Enquete',
    create_link: 'Link',
    create_draft: 'Rascunhos',
    whats_on_your_mind: 'O que está acontecendo?',
    publish: 'Publicar',
    add_photos: 'Fotos / Vídeo',
    add_location: 'Localização',
    add_tags: 'Tags',
    poll_question: 'Faça uma pergunta...',
    poll_option: 'Opção',
    add_option: '+ Adicionar opção',
    search_placeholder: 'Buscar pessoas, hashtags, temas...',
    recent_searches: 'Buscas recentes',
    clear_all: 'Limpar tudo',
    trending_topics: 'Temas em Alta',
    top_creators: 'Criadores Populares',
    trending_hashtags: 'Hashtags em Alta',
    photos: 'Fotos',
    videos: 'Vídeos',
    people: 'Pessoas',
    topics: 'Tópicos',
    messages_title: 'Mensagens',
    chats: 'Conversas',
    groups: 'Grupos',
    search_messages: 'Buscar mensagens...',
    online_now: 'Online',
    offline: 'Offline',
    type_a_message: 'Digite uma mensagem...',
    voice_recording: 'Gravando voz...',
    translate: 'Traduzir',
    show_original: 'Ver original',
    show_translation: 'Ver tradução',
    reply: 'Responder',
    copy: 'Copiar',
    pin: 'Fixar',
    edit: 'Editar',
    delete: 'Excluir',
    report: 'Denunciar',
    posts_tab: 'Publicações',
    media_tab: 'Mídias',
    reposts_tab: 'Reposts',
    saved_tab: 'Salvos',
    tagged_tab: 'Marcados',
    edit_profile: 'Editar Perfil',
    share_profile: 'Compartilhar Perfil',
    followers: 'Inscritos',
    posts: 'Publicações',
    highlights: 'Destaques',
    new_highlight: 'Novo',
    no_posts_yet: 'Nenhuma publicação ainda.',
    no_saved_yet: 'Nenhuma publicação salva.',
    settings_title: 'Configurações',
    restore_avatar: 'Alterar foto',
    name: 'Nome',
    surname: 'Sobrenome',
    bio: 'Bio',
    bio_placeholder: 'Conte sobre você',
    links: 'Links',
    add_links: 'Adicionar links',
    settings_tips: 'Gorjetas & Recompensas',
    settings_language: 'Idioma',
    settings_content_notifications: 'Conteúdo & notificações',
    settings_appearance: 'Aparência',
    settings_privacy_security: 'Privacidade & segurança',
    settings_wallet: 'Carteira & Pagamentos',
    settings_help: 'Central de Ajuda',
    settings_download_data: 'Baixar seus dados',
    settings_deactivate: 'Desativar conta',
    settings_delete: 'Excluir conta permanentemente',
    settings_about: 'Sobre o enmmoe',
    dark_mode: 'Modo Escuro',
    light_mode: 'Modo Claro',
    system_mode: 'Modo do Sistema',
    active_sessions: 'Sessões Ativas',
    two_factor_auth: 'Autenticação em 2 Etapas',
    blocked_accounts: 'Contas Bloqueadas',
    logout: 'Sair',
    save_changes: 'Salvar alterações',
    cancel: 'Cancelar',
    notifications_title: 'Notificações',
    all_notifs: 'Todas',
    mentions_notifs: 'Menções',
    likes_notifs: 'Curtidas',
    comments_notifs: 'Comentários',
    follows_notifs: 'Inscrições',
    mark_all_read: 'Marcar tudo como lido',
    no_notifications: 'Nenhuma notificação.',
  },
  de: {
    nav_home: 'Startseite',
    nav_messages: 'Nachrichten',
    nav_create: 'Erstellen',
    nav_discover: 'Entdecken',
    nav_profile: 'Profil',
    feed_for_you: 'Für dich',
    feed_following: 'Abonnements',
    feed_trending: 'Trends',
    stories: 'Storys',
    add_story: 'Deine Story',
    follow: 'Abonnieren',
    following: 'Abonniert',
    suggested_for_you: 'Vorschläge für dich',
    like: 'Gefällt mir',
    comment: 'Kommentieren',
    share: 'Teilen',
    save: 'Speichern',
    repost: 'Repost',
    views: 'Aufrufe',
    likes: 'Likes',
    comments: 'Kommentare',
    shares: 'Shares',
    write_comment: 'Kommentar schreiben...',
    post_comment: 'Posten',
    view_all_comments: 'Alle Kommentare anzeigen',
    no_comments_yet: 'Noch keine Kommentare.',
    poll_vote: 'Abstimmen',
    poll_votes: 'Stimmen',
    poll_ended: 'Umfrage beendet',
    reaction_like: 'Gefällt mir',
    reaction_love: 'Liebe',
    reaction_funny: 'Lustig',
    reaction_fire: 'Feuer',
    reaction_wow: 'Wow',
    reaction_sad: 'Traurig',
    create_title: 'Inhalt erstellen',
    create_post: 'Beitrag',
    create_story: 'Story',
    create_video: 'Kurzvideo',
    create_poll: 'Umfrage',
    create_link: 'Link',
    create_draft: 'Entwürfe',
    whats_on_your_mind: 'Was gibt es Neues?',
    publish: 'Veröffentlichen',
    add_photos: 'Fotos / Video',
    add_location: 'Standort',
    add_tags: 'Tags',
    poll_question: 'Stelle eine Frage...',
    poll_option: 'Option',
    add_option: '+ Option hinzufügen',
    search_placeholder: 'Personen, Hashtags, Themen...',
    recent_searches: 'Letzte Suchen',
    clear_all: 'Alle löschen',
    trending_topics: 'Trend-Themen',
    top_creators: 'Beliebte Creators',
    trending_hashtags: 'Trend-Hashtags',
    photos: 'Fotos',
    videos: 'Videos',
    people: 'Personen',
    topics: 'Themen',
    messages_title: 'Nachrichten',
    chats: 'Chats',
    groups: 'Gruppen',
    search_messages: 'Nachrichten suchen...',
    online_now: 'Online',
    offline: 'Offline',
    type_a_message: 'Nachricht eingeben...',
    voice_recording: 'Sprachaufnahme...',
    translate: 'Übersetzen',
    show_original: 'Original anzeigen',
    show_translation: 'Übersetzung anzeigen',
    reply: 'Antworten',
    copy: 'Kopieren',
    pin: 'Anheften',
    edit: 'Bearbeiten',
    delete: 'Löschen',
    report: 'Melden',
    posts_tab: 'Beiträge',
    media_tab: 'Medien',
    reposts_tab: 'Reposts',
    saved_tab: 'Gespeichert',
    tagged_tab: 'Markiert',
    edit_profile: 'Profil bearbeiten',
    share_profile: 'Profil teilen',
    followers: 'Abonnenten',
    posts: 'Beiträge',
    highlights: 'Highlights',
    new_highlight: 'Neu',
    no_posts_yet: 'Noch keine Beiträge.',
    no_saved_yet: 'Keine gespeicherten Beiträge.',
    settings_title: 'Einstellungen',
    restore_avatar: 'Foto ändern',
    name: 'Vorname',
    surname: 'Nachname',
    bio: 'Biografie',
    bio_placeholder: 'Erzähle etwas über dich',
    links: 'Links',
    add_links: 'Links hinzufügen',
    settings_tips: 'Trinkgelder & Creator-Prämien',
    settings_language: 'Sprache',
    settings_content_notifications: 'Inhalte & Benachrichtigungen',
    settings_appearance: 'Erscheinungsbild',
    settings_privacy_security: 'Privatsphäre & Sicherheit',
    settings_wallet: 'Wallet & Zahlungen',
    settings_help: 'Hilfe-Center',
    settings_download_data: 'Daten herunterladen',
    settings_deactivate: 'Konto deaktivieren',
    settings_delete: 'Konto dauerhaft löschen',
    settings_about: 'Über enmmoe',
    dark_mode: 'Dunkelmodus',
    light_mode: 'Hellmodus',
    system_mode: 'Systemmodus',
    active_sessions: 'Aktive Sitzungen',
    two_factor_auth: 'Zwei-Faktor-Authentifizierung',
    blocked_accounts: 'Blockierte Konten',
    logout: 'Abmelden',
    save_changes: 'Speichern',
    cancel: 'Abbrechen',
    notifications_title: 'Benachrichtigungen',
    all_notifs: 'Alle',
    mentions_notifs: 'Erwähnungen',
    likes_notifs: 'Likes',
    comments_notifs: 'Kommentare',
    follows_notifs: 'Abonnements',
    mark_all_read: 'Alle als gelesen markieren',
    no_notifications: 'Keine Benachrichtigungen.',
  },
  ru: {
    nav_home: 'Главная',
    nav_messages: 'Сообщения',
    nav_create: 'Создать',
    nav_discover: 'Обзор',
    nav_profile: 'Профиль',
    feed_for_you: 'Для вас',
    feed_following: 'Подписки',
    feed_trending: 'В тренде',
    stories: 'Истории',
    add_story: 'Ваша история',
    follow: 'Подписаться',
    following: 'Вы подписаны',
    suggested_for_you: 'Рекомендации для вас',
    like: 'Нравится',
    comment: 'Комментарий',
    share: 'Поделиться',
    save: 'Сохранить',
    repost: 'Репост',
    views: 'просмотров',
    likes: 'лайков',
    comments: 'комментариев',
    shares: 'репостов',
    write_comment: 'Написать комментарий...',
    post_comment: 'Опубликовать',
    view_all_comments: 'Посмотреть все комментарии',
    no_comments_yet: 'Пока нет комментариев. Будьте первым!',
    poll_vote: 'Голосовать',
    poll_votes: 'голосов',
    poll_ended: 'Опрос завершён',
    reaction_like: 'Класс',
    reaction_love: 'Любовь',
    reaction_funny: 'Ха-ха',
    reaction_fire: 'Огонь',
    reaction_wow: 'Вау',
    reaction_sad: 'Грустно',
    create_title: 'Создать публикацию',
    create_post: 'Пост',
    create_story: 'История',
    create_video: 'Клип',
    create_poll: 'Опрос',
    create_link: 'Ссылка',
    create_draft: 'Черновики',
    whats_on_your_mind: 'Что нового?',
    publish: 'Опубликовать',
    add_photos: 'Фото / Видео',
    add_location: 'Место',
    add_tags: 'Теги',
    poll_question: 'Задайте вопрос...',
    poll_option: 'Вариант',
    add_option: '+ Добавить вариант',
    search_placeholder: 'Поиск людей, тегов, тем...',
    recent_searches: 'Недавний поиск',
    clear_all: 'Очистить всё',
    trending_topics: 'Трендовые темы',
    top_creators: 'Популярные авторы',
    trending_hashtags: 'Популярные хэштеги',
    photos: 'Фото',
    videos: 'Видео',
    people: 'Люди',
    topics: 'Темы',
    messages_title: 'Сообщения',
    chats: 'Чаты',
    groups: 'Группы',
    search_messages: 'Поиск сообщений...',
    online_now: 'В сети',
    offline: 'Не в сети',
    type_a_message: 'Напишите сообщение...',
    voice_recording: 'Запись голоса...',
    translate: 'Перевести',
    show_original: 'Оригинал',
    show_translation: 'Перевод',
    reply: 'Ответить',
    copy: 'Копировать',
    pin: 'Закрепить',
    edit: 'Редактировать',
    delete: 'Удалить',
    report: 'Пожаловаться',
    posts_tab: 'Посты',
    media_tab: 'Медиа',
    reposts_tab: 'Репосты',
    saved_tab: 'Сохранённые',
    tagged_tab: 'Отметки',
    edit_profile: 'Редактировать профиль',
    share_profile: 'Поделиться профилем',
    followers: 'Подписчики',
    posts: 'Публикации',
    highlights: 'Актуальное',
    new_highlight: 'Новое',
    no_posts_yet: 'Публикаций пока нет.',
    no_saved_yet: 'Нет сохранённых постов.',
    settings_title: 'Настройки',
    restore_avatar: 'Изменить фото',
    name: 'Имя',
    surname: 'Фамилия',
    bio: 'О себе',
    bio_placeholder: 'Расскажите о себе',
    links: 'Ссылки',
    add_links: 'Добавить ссылки',
    settings_tips: 'Чаевые и награды авторам',
    settings_language: 'Язык',
    settings_content_notifications: 'Контент и уведомления',
    settings_appearance: 'Внешний вид',
    settings_privacy_security: 'Конфиденциальность и безопасность',
    settings_wallet: 'Кошелек и выплаты',
    settings_help: 'Центр помощи',
    settings_download_data: 'Скачать данные',
    settings_deactivate: 'Деактивировать аккаунт',
    settings_delete: 'Удалить аккаунт навсегда',
    settings_about: 'О enmmoe',
    dark_mode: 'Тёмная тема',
    light_mode: 'Светлая тема',
    system_mode: 'Системная тема',
    active_sessions: 'Активные сессии',
    two_factor_auth: 'Двухфакторная аутентификация',
    blocked_accounts: 'Заблокированные аккаунты',
    logout: 'Выйти',
    save_changes: 'Сохранить',
    cancel: 'Отмена',
    notifications_title: 'Уведомления',
    all_notifs: 'Все',
    mentions_notifs: 'Упоминания',
    likes_notifs: 'Лайки',
    comments_notifs: 'Комментарии',
    follows_notifs: 'Подписки',
    mark_all_read: 'Прочитать все',
    no_notifications: 'Нет уведомлений.',
  },
};

export const UI_TRANSLATIONS: Record<LanguageCode, Record<string, string>> = {} as any;

const expandKeyFirstCatalog = (
  catalog: Record<string, Record<LanguageCode, string>>,
  code: LanguageCode
): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [key, map] of Object.entries(catalog)) {
    if (map && typeof map[code] === 'string') {
      out[key] = map[code];
    }
  }
  return out;
};

const baseEnglish: Record<string, string> = {
  ...(TRANSLATIONS.en || {}),
  ...(ADDITIONAL_UI_TRANSLATIONS.en || {}),
  ...(EXTENDED_TRANSLATIONS.en || {}),
  ...(SUPPLEMENTAL_CORE_KEYS.en || {}),
  ...expandKeyFirstCatalog(ACTION_AUDIT_TRANSLATIONS, 'en'),
  ...expandKeyFirstCatalog(MESSAGES_AUDIT_TRANSLATIONS, 'en'),
  ...expandKeyFirstCatalog(COMPLETE_TRANSLATIONS_PART1, 'en'),
  ...expandKeyFirstCatalog(COMPLETE_TRANSLATIONS_PART2, 'en'),
  ...expandKeyFirstCatalog(COMPLETE_TRANSLATIONS_GAME, 'en'),
  ...expandKeyFirstCatalog(ADDITIONAL_COMPLETE_TRANSLATIONS, 'en'),
};

SUPPORTED_LANGUAGES.forEach(({ code }) => {
  UI_TRANSLATIONS[code] = {
    ...baseEnglish,
    ...(TRANSLATIONS[code] || {}),
    ...(ADDITIONAL_UI_TRANSLATIONS[code] || {}),
    ...(EXTENDED_TRANSLATIONS[code] || {}),
    ...(NEW_LANGUAGE_TRANSLATIONS[code] || {}),
    ...(SUPPLEMENTAL_CORE_KEYS[code] || {}),
    ...(GAP_FILL_TRANSLATIONS[code] || {}),
    ...expandKeyFirstCatalog(ACTION_AUDIT_TRANSLATIONS, code),
    ...expandKeyFirstCatalog(MESSAGES_AUDIT_TRANSLATIONS, code),
    ...expandKeyFirstCatalog(COMPLETE_TRANSLATIONS_PART1, code),
    ...expandKeyFirstCatalog(COMPLETE_TRANSLATIONS_PART2, code),
    ...expandKeyFirstCatalog(COMPLETE_TRANSLATIONS_GAME, code),
    ...expandKeyFirstCatalog(ADDITIONAL_COMPLETE_TRANSLATIONS, code),
  };
});

const LOCALE_MAP: Partial<Record<LanguageCode, string>> = {
  fil: 'tl-PH',
  zh: 'zh-CN',
  my: 'my-MM',
  am: 'am-ET',
  ti: 'ti-ER',
  om: 'om-ET',
  so: 'so-SO',
  fa: 'fa-IR',
  ur: 'ur-PK',
  bn: 'bn-BD',
  sw: 'sw-KE',
};

export function getIntlLocale(lang: LanguageCode): string {
  return LOCALE_MAP[lang] || lang || 'en';
}

export function formatLocalizedTime(
  value: string | number | Date,
  lang: LanguageCode,
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value ?? '');
    return new Intl.DateTimeFormat(getIntlLocale(lang), {
      hour: '2-digit',
      minute: '2-digit',
      ...options,
    }).format(date);
  } catch {
    return String(value ?? '');
  }
}

export function formatLocalizedDate(
  value: string | number | Date,
  lang: LanguageCode,
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value ?? '');
    return new Intl.DateTimeFormat(getIntlLocale(lang), {
      month: 'short',
      day: 'numeric',
      ...options,
    }).format(date);
  } catch {
    return String(value ?? '');
  }
}

export function formatLocalizedNumber(value: number, lang: LanguageCode): string {
  try {
    return new Intl.NumberFormat(getIntlLocale(lang)).format(value);
  } catch {
    return String(value);
  }
}

export type TranslationVars = Record<string, string | number>;

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}|\{(\w+)\}/g, (_match, k1, k2) => {
    const key = k1 || k2;
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      return String(vars[key]);
    }
    return _match;
  });
}

export interface TranslationProviderStatus {
  provider: 'google_cloud_translate';
  configured: boolean;
  missingEnv: string[];
  supportedCount: number;
  cachedEntries: number;
}

export async function fetchTranslationProviderStatus(): Promise<TranslationProviderStatus | null> {
  try {
    const res = await apiFetch('/api/i18n/status', { suppressSessionExpired: true });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.configured === 'boolean') {
      return data as TranslationProviderStatus;
    }
    return null;
  } catch {
    return null;
  }
}

export async function requestUiTranslationBatch(params: {
  targetLanguage: LanguageCode;
  items: Array<{ key: string; text: string }>;
  authToken?: string | null;
}): Promise<
  | { ok: true; translations: Record<string, string>; cachedCount: number }
  | { ok: false; configured: boolean; status: number; error: string }
> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.authToken) {
      headers.Authorization = `Bearer ${params.authToken}`;
    }
    const res = await apiFetch('/api/i18n/translate-batch', {
      method: 'POST',
      headers,
      suppressSessionExpired: true,
      body: JSON.stringify({
        targetLanguage: params.targetLanguage,
        sourceLanguage: 'en',
        items: params.items,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        configured: data?.configured !== false,
        status: res.status,
        error: data?.error || `Translation service error (${res.status})`,
      };
    }
    return {
      ok: true,
      translations: data.translations || {},
      cachedCount: Number(data.cachedCount || 0),
    };
  } catch {
    return {
      ok: false,
      configured: true,
      status: 0,
      error: 'Translation service unreachable. Using bundled translations.',
    };
  }
}

interface LanguageContextType {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string, defaultVal?: string, vars?: TranslationVars) => string;
  tPlural: (
    keyBase: string,
    count: number,
    singularFallback: string,
    pluralFallback?: string
  ) => string;
  isRtl: boolean;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: () => {},
  t: (key: string, defaultVal?: string, vars?: TranslationVars) =>
    interpolate(defaultVal || key, vars),
  tPlural: (_keyBase: string, count: number, singularFallback: string, pluralFallback?: string) =>
    `${count} ${count === 1 ? singularFallback : pluralFallback || `${singularFallback}s`}`,
  isRtl: false,
});

const syncDocumentLanguage = (lang: LanguageCode) => {
  if (typeof document === 'undefined') return;
  const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === lang);
  document.documentElement.setAttribute('lang', getIntlLocale(lang));
  document.documentElement.setAttribute('dir', langObj?.isRtl ? 'rtl' : 'ltr');
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = (safeStorage.getItem('enmmoe_language') ||
        safeStorage.getItem('flirthubx_language')) as LanguageCode;
      return saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved) ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  const setLanguage = (lang: LanguageCode) => {
    const validLang = SUPPORTED_LANGUAGES.some((l) => l.code === lang) ? lang : 'en';
    setLanguageState(validLang);
    try {
      safeStorage.setItem('enmmoe_language', validLang);
    } catch {
      // ignore
    }
    syncDocumentLanguage(validLang);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('enmmoe:language-changed', { detail: { language: validLang } }));
    }
  };

  useEffect(() => {
    syncDocumentLanguage(language);
  }, [language]);

  const t = (key: string, defaultVal?: string, vars?: TranslationVars): string => {
    if (!key) return interpolate(defaultVal || '', vars);
    const currentMap = UI_TRANSLATIONS[language] || UI_TRANSLATIONS.en;

    // 1. Direct exact key match
    if (currentMap && currentMap[key]) {
      return interpolate(currentMap[key], vars);
    }

    // 2. Normalized key match (e.g. "Continue Reading" -> "continue_reading")
    const normalizedKey = key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (currentMap && currentMap[normalizedKey]) {
      return interpolate(currentMap[normalizedKey], vars);
    }

    // 3. Fallback to English value reverse lookup if key was English label
    if (language !== 'en' && currentMap && UI_TRANSLATIONS.en) {
      const searchTarget = (defaultVal || key).trim().toLowerCase();
      const matchedKey = Object.keys(UI_TRANSLATIONS.en).find(
        (k) => UI_TRANSLATIONS.en[k]?.toLowerCase() === searchTarget
      );
      if (matchedKey && currentMap[matchedKey]) {
        return interpolate(currentMap[matchedKey], vars);
      }
    }

    // 4. Fallback to English dictionary
    if (UI_TRANSLATIONS.en && UI_TRANSLATIONS.en[key]) {
      return interpolate(UI_TRANSLATIONS.en[key], vars);
    }
    if (UI_TRANSLATIONS.en && UI_TRANSLATIONS.en[normalizedKey]) {
      return interpolate(UI_TRANSLATIONS.en[normalizedKey], vars);
    }

    return interpolate(defaultVal || key, vars);
  };

  const tPlural = (
    keyBase: string,
    count: number,
    singularFallback: string,
    pluralFallback?: string
  ): string => {
    let category: Intl.LDMLPluralRule = count === 1 ? 'one' : 'other';
    try {
      category = new Intl.PluralRules(getIntlLocale(language)).select(count);
    } catch {
      category = count === 1 ? 'one' : 'other';
    }
    const formattedCount = formatLocalizedNumber(count, language);
    const candidateKey = `${keyBase}_${category}`;
    const currentMap = UI_TRANSLATIONS[language] || UI_TRANSLATIONS.en;
    const raw =
      currentMap?.[candidateKey] ||
      currentMap?.[`${keyBase}_${category === 'one' ? 'one' : 'other'}`] ||
      (category === 'one' ? singularFallback : pluralFallback || `${singularFallback}s`);
    if (raw.includes('{count}') || raw.includes('{{count}}')) {
      return interpolate(raw, { count: formattedCount });
    }
    return `${formattedCount} ${raw}`;
  };

  const isRtl = RTL_LANGUAGE_CODES.has(language);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, tPlural, isRtl }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
