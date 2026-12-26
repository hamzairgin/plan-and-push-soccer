// Complete TR / EN localization dictionary (persisted in localStorage)

const LANG_KEY = 'ppsoccer_lang';

export const TRANSLATIONS = {
  tr: {
    // Auth & Login
    auth_loading: 'Oturum kontrol ediliyor…',
    auth_badge: '3D EŞ ZAMANLI ARCADE FUTBOL',
    auth_invite_generic: '🔗 Oda davetine katılmak için giriş yapın',
    auth_invite_code: '🔗 "{code}" odasına katılmak için giriş yapın',
    auth_google_btn: 'Google ile Giriş Yap',
    auth_guest_btn: '👤 Misafir Olarak Devam Et',
    auth_note: 'Karakter özelleştirme, kalıcı gol/asist ve kupa istatistikleri için Google hesabı gerekir.',
    badge_google: 'Google',
    badge_guest: 'Misafir',
    btn_upgrade_google: 'Google ile Giriş Yap',
    btn_logout: 'Çıkış Yap',
    btn_leaderboard: '🏆 Sıralama',
    btn_character: '👕 Karakterim',
    guest_lobby_note: 'Karakter özelleştirme ve kalıcı istatistikler için Google hesabı gerekir.',

    // Username Setup
    username_badge: 'YENİ OYUNCU',
    username_title: 'Kullanıcı Adını Seç',
    username_sub: 'Sahada ve sıralamada görünecek benzersiz adını belirle.',
    username_placeholder: 'örn. Golcu_10',
    username_hint: '3–16 karakter • Türkçe/Latin harf, rakam ve alt çizgi (_)',
    username_submit: 'Kaydet ve Devam Et',
    username_checking: 'Kontrol ediliyor…',

    // Main Menu (clean layout)
    menu_normal_title: 'Normal Mod',
    menu_normal_sub: 'Çevrimiçi Oda Kur / Katıl',
    menu_tournament_title: 'Turnuva Modu',
    menu_tournament_sub: '16 Takımlı Eleme Turnuvası',
    menu_training_title: 'Antrenman',
    menu_training_sub: 'Botlara Karşı Hızlı Maç',
    menu_settings_btn: '⚙️ Ayarlar',

    // Settings Modal
    settings_title: '⚙️ Ayarlar',
    settings_lang_label: 'DİL / LANGUAGE',
    settings_volume_label: 'SES SEVİYESİ',
    settings_mute: 'Sesi Kapat',
    settings_unmute: 'Sesi Aç',
    settings_close: 'Kapat',

    // Common labels & buttons
    label_match_size: 'MAÇ BOYUTU',
    label_arena: 'SAHA SEÇİMİ',
    label_arena_short: 'SAHA:',
    label_size_short: 'BOYUT:',
    label_your_team: 'TAKIMIN',
    label_your_role: 'ROLÜN',
    label_team_blue: 'Mavi',
    label_team_red: 'Kırmızı',
    label_role_outfield: 'Saha Oyuncusu',
    label_role_gk: 'Kaleci',
    btn_back: 'Geri',
    btn_cancel: 'İptal',
    btn_save: 'Kaydet',
    btn_saving: 'Kaydediliyor…',
    btn_close: 'Kapat',
    btn_refresh: 'Yenile',
    btn_update: 'Güncelle',
    btn_join: 'Katıl',
    btn_kickoff: 'Maça Başla!',
    btn_leave_lobby: 'Lobiden Ayrıl',
    btn_start_match: 'Maçı Başlat!',
    btn_copy_invite: '🔗 Davet Linki Kopyala',
    btn_copied: 'Kopyalandı! ✓',
    btn_home_title: 'Ana Menü',

    // Arenas
    arena_sokak: '🚗 Sokak',
    arena_halisaha: '🏟️ Halısaha',
    arena_orman: '🌲 Orman',
    arena_random: '🎲 Karışık',
    arena_gercekci: '🏟️ Gerçekçi Saha',
    arena_desc_sokak: 'Asfalt sokak • Taş direkler • Park etmiş arabalar',
    arena_desc_halisaha: 'Çizgili suni çim • Tel örgü kafes • Gece projektörleri',
    arena_desc_orman: 'Doğal çim • Ağaç direkler • Orman açıklığı',
    arena_desc_random: 'Her tur farklı bir saha seçilir',
    arena_rule_halisaha: 'Üst file aktif — top dışarı çıkmaz.',
    arena_rule_open: 'Yanlar sabit duvar • Kale arkasından havadan çıkarsa aut o kaleden, korner diğer kaleciden başlar.',
    arena_rule_random: 'Her tur farklı saha seçilir (saha kuralları geçerlidir).',
    arena_rule_gercekci: 'Duvar yok • Taç, Aut ve Korner kuralları aktif.',

    // Tournament Rules Mode
    tourn_rules_label: 'TURNUVA KURALLARI',
    tourn_rules_normal: '⚡ Normal Mod',
    tourn_rules_realistic: '🏟️ Gerçekçi Mod',

    // Training Setup
    train_title: '⚽ Antrenman Modu',
    train_tip: 'Takım arkadaşı botlar <b>PLAN!</b> fazında oklarını gösterir. Kaleciler hem <b>PLAN!</b> hem <b>PUSH!</b> fazında gerçek zamanlı hareket eder.',

    // Online Hub & Lobby
    online_title: '🌐 Normal Mod',
    online_nick_label: 'OYUNCU ADI',
    online_nick_placeholder: 'Adın',
    online_join_label: 'ODA KODUYLA KATIL',
    online_host_label: 'YENİ ODA KUR (TARAYICIN SUNUCU OLUR)',
    online_create_btn: '+ Oda Kur (Kurucu)',
    online_tip: 'Doğrudan tarayıcılar arası <b>WebRTC (PeerJS)</b> bağlantısı — lobideki <b>Davet Linki Kopyala</b> ile arkadaşlarını tek tıkla çağır.',
    lobby_title: 'Maç Lobisi',
    lobby_title_coop: 'Turnuva Co-op Lobisi',
    lobby_sub: 'Takımını ve rolünü seç',
    lobby_sub_coop: 'Arkadaşlarınla aynı takımda Son 16’ya çık!',
    lobby_room_code: 'ODA KODU',
    lobby_your_name: 'ADIN:',
    lobby_fill_bots: 'AI Bot Doldur',
    lobby_blue_team: 'MAVİ TAKIM',
    lobby_red_team: 'KIRMIZI TAKIM',
    lobby_your_squad: 'TAKIMIN (CO-OP)',
    lobby_opponent_info: 'TURNUVA BİLGİSİ',
    lobby_waiting_host: 'Kurucunun başlatması bekleniyor…',
    lobby_slot_bot: 'AI Bot (Açık)',
    lobby_slot_open: 'Açık Slot',
    lobby_kicked_msg: 'Odadan çıkarıldınız.',
    lobby_kick_title: '{name} oyuncusunu odadan at',
    lobby_start_tournament: '🏆 Turnuvayı Başlat!',

    // Tournament Setup & Bracket
    tourn_setup_title: '🏆 Turnuva Modu',
    tourn_team_name_label: 'TAKIM ADIN',
    tourn_team_name_placeholder: 'örn. FC Yıldız',
    tourn_kit_label: 'TAKIM FORMASI',
    tourn_play_mode_label: 'OYUN MODU',
    tourn_mode_solo: '🤖 Tek Kişilik',
    tourn_mode_coop: '👥 Co-op Oda',
    tourn_coop_join_label: 'CO-OP ODASINA KATIL',
    tourn_start_solo: '🏆 Turnuvaya Başla',
    tourn_start_coop: '+ Co-op Turnuva Odası Kur',
    tourn_round_r16: 'SON 16',
    tourn_round_qf: 'ÇEYREK FİNAL',
    tourn_round_sf: 'YARI FİNAL',
    tourn_round_final: 'FİNAL',
    tourn_trophy_sub: '16 TAKIM • ELEME',
    tourn_next_match: 'Sonraki Maç →',
    tourn_new_tournament: 'Yeni Turnuva',
    tourn_waiting_host: 'Kurucunun sonraki maçı başlatması bekleniyor…',
    tourn_round_complete: 'Tur tamamlandı • Sıradaki: {round}',
    tourn_eliminated_title: 'ELENDİNİZ — {round}',
    tourn_champion_title: '🏆 ŞAMPİYON! — {team}',
    tourn_view_bracket: 'Braketi Gör',
    tourn_final_badge: 'FİNAL',
    tourn_tbd: '—',
    tourn_ai_note: 'Beraberlik yok: 90’ sonunda eşitlik varsa Altın Gol uzatması oynanır!',
    tourn_club_meta: '{team} • {arena} • {size}',

    // In-Match HUD
    hud_team_blue: 'MAVİ',
    hud_team_red: 'KIRMIZI',
    hud_turn: 'Tur {n}',
    hud_phase_plan: 'PLAN!',
    hud_phase_push: 'PUSH!',
    hud_phase_goal: 'GOL!',
    hud_phase_halftime: 'DEVRE',
    hud_phase_gg: 'ALTIN GOL',
    hud_phase_end: 'SONUÇ!',
    hud_exit: '✕ Çıkış',
    hud_gfx_high: 'Grafik: Yüksek',
    hud_gfx_low: 'Grafik: Düşük',
    hud_fs_enter: '⛶ Tam Ekran',
    hud_fs_exit: '⛶ Küçült',
    hud_fs_hint: 'Ana Ekrana Ekle',
    hud_sound_on: '🔊 Ses',
    hud_sound_off: '🔇 Sessiz',
    hud_settings_aria: 'Ayarlar',
    hud_strike_title: 'VURUŞ NOKTASI',
    hud_strike_center: 'Merkez',
    hud_strike_straight: 'Merkez • Düz',
    hud_strike_rl_curl: 'Sağdan Sola Falso',
    hud_strike_lr_curl: 'Soldan Sağa Falso',
    hud_strike_l_curl: 'Sola Kavis',
    hud_strike_r_curl: 'Sağa Kavis',
    hud_strike_chip: 'Aşırtma',
    hud_strike_low: 'Sert Alçak',
    hud_act_shoot: 'ŞUT',
    hud_act_pass: 'PAS',
    hud_act_dribble: 'DRİBLİNG',
    hud_act_fts: 'ŞUT (Gelişine)',
    hud_act_move: 'HAREKET',
    hud_ready: 'HAZIR!',
    hud_ready_done: 'HAZIR ✓',
    hud_pushing: '⚡ OYNANIYOR…',
    hud_gk_pill: '🧤 KALECİ',
    hud_gk_hands_pill: '🧤 ELDE — PAS PLANLA',
    hud_gk_feet_pill: '🦶 AYAKLA — PAS/UZAKLAŞTIR',
    hud_gk_dive: 'DAL!',
    hud_gk_jump: 'ZIPLA!',
    hud_gk_dive_label: 'DALIŞ',
    restart_out: 'AUT!',
    restart_corner: 'KORNER!',
    restart_throw_in: 'TAÇ!',
    restart_sub_gk: '{team} kaleciden başlıyor',
    restart_sub_throw: '{team} taç atışı',
    restart_sub_corner: '{team} köşe vuruşu',
    hud_you: '★ SEN',
    hud_you_gk: '★ SEN • GK',

    // Splash Banners & End Screen
    splash_goal: 'GOL!',
    splash_goal_team: '{team} GOL ATTI!',
    splash_own_goal: '{team} • KENDİ KALESİNE',
    splash_assist_you: '🎯 ASİST!',
    splash_assist_by: '🎯 Asist: {name}',
    splash_goal_by: 'Gol: {name}',
    splash_halftime: 'DEVRE ARASI',
    splash_halftime_sub: 'Kaleler Değişiyor!',
    splash_golden_goal: '⚡ ALTIN GOL!',
    splash_golden_goal_sub: 'İlk gol atan kazanır!',
    splash_out_high: 'AUT!',
    splash_out_high_sub: 'Üstten Dışarı',
    end_wins: '{team} KAZANDI!',
    end_draw: 'BERABERE!',
    end_rematch: 'Rematch',
    end_lobby: 'Lobi',
    end_waiting_host: 'Host bekleniyor…',

    // Portrait Rotate Overlay
    rotate_title: 'Daha iyi oyun deneyimi için telefonunuzu yan çevirin',
    rotate_sub: 'Yatay moda geçince oyun otomatik devam eder',

    // Character Modal
    char_title: '👕 Karakterim',
    char_drag_hint: 'Döndürmek için sürükle',
    char_guest_note: 'Kalıcı kaydetme için Google ile giriş yapın (önizleme yerel olarak saklanır).',
    char_hair_label: 'SAÇ MODELİ / ŞAPKA',
    char_glasses_label: 'GÖZLÜK',
    char_hair_color_label: 'SAÇ RENGİ',
    char_skin_color_label: 'TEN RENGİ',
    char_boot_color_label: 'KRAMPON RENGİ',
    char_number_label: 'FORMA NUMARASI (1–99)',

    // Kit Voting Modal
    kit_title: '👕 Soyunma Odası — Forma Oylaması',
    kit_sub_default: 'Takımının formasını seç',
    kit_sub_train: 'Takımının formasını seç — rakip otomatik zıt renk giyer',
    kit_sub_online: 'Kendi takımın için oy ver! Çakışmalar otomatik çözülür.',
    kit_opp_label: 'Rakip Forması:',
    kit_start_btn: 'Maça Başla',
    kit_online_wait: 'Oylama bitince maç başlıyor…',
    kit_votes_count: '{n} oy',

    // Leaderboard Modal
    lb_title: '🏆 Sunucu Sıralaması',
    lb_tab_goals: '⚽ Gol Krallığı',
    lb_tab_assists: '🎯 Asist Krallığı',
    lb_mode_total: '📊 Toplam',
    lb_mode_per_match: '📈 Maç Başına',
    lb_loading: 'Yükleniyor…',
    lb_empty: 'Henüz sıralamada oyuncu yok. İlk maçı bitir ve zirveye çık!',
    lb_empty_per_match: 'Henüz en az 1 maç bitiren oyuncu yok.',
    lb_you_suffix: ' (Sen)',
    lb_abbr_g: 'G',
    lb_abbr_a: 'A',
    lb_abbr_m: 'M',
    lb_abbr_w: 'G',
    lb_reset_btn: '🗑️ Sıralamayı Sıfırla',
    lb_reset_confirm: 'Tüm sunucu sıralamasını ve oyuncu istatistiklerini sıfırlamak istediğine emin misin?',
    lb_reset_confirm_yes: 'Evet, Sıfırla',
    lb_reset_busy: 'Sıfırlanıyor…',
    lb_reset_success: 'Sıralama sıfırlandı ({n} oyuncu).',
    lb_reset_denied: 'Sıfırlama izni reddedildi. Firestore kurallarını kontrol edin.',
    lb_reset_failed: 'Sıralama sıfırlanamadı. Lütfen tekrar deneyin.',
  },

  en: {
    // Auth & Login
    auth_loading: 'Checking session…',
    auth_badge: '3D SIMULTANEOUS ARCADE FOOTBALL',
    auth_invite_generic: '🔗 Sign in to join the room invite',
    auth_invite_code: '🔗 Sign in to join room "{code}"',
    auth_google_btn: 'Sign in with Google',
    auth_guest_btn: '👤 Continue as Guest',
    auth_note: 'Google account is required for character customization, career stats, and tournament trophies.',
    badge_google: 'Google',
    badge_guest: 'Guest',
    btn_upgrade_google: 'Sign in with Google',
    btn_logout: 'Sign Out',
    btn_leaderboard: '🏆 Rankings',
    btn_character: '👕 Character',
    guest_lobby_note: 'Sign in with Google to customize your character and save career stats.',

    // Username Setup
    username_badge: 'NEW PLAYER',
    username_title: 'Choose Your Username',
    username_sub: 'Pick a unique name shown on the pitch and leaderboard.',
    username_placeholder: 'e.g. Striker_10',
    username_hint: '3–16 chars • Letters, numbers, and underscores (_)',
    username_submit: 'Save & Continue',
    username_checking: 'Checking…',

    // Main Menu
    menu_normal_title: 'Normal Mode',
    menu_normal_sub: 'Create / Join Online Room',
    menu_tournament_title: 'Tournament Mode',
    menu_tournament_sub: '16-Team Knockout Cup',
    menu_training_title: 'Training',
    menu_training_sub: 'Quick Match vs. Bots',
    menu_settings_btn: '⚙️ Settings',

    // Settings Modal
    settings_title: '⚙️ Settings',
    settings_lang_label: 'LANGUAGE / DİL',
    settings_volume_label: 'MASTER VOLUME',
    settings_mute: 'Mute',
    settings_unmute: 'Unmute',
    settings_close: 'Close',

    // Common labels & buttons
    label_match_size: 'MATCH SIZE',
    label_arena: 'ARENA',
    label_arena_short: 'ARENA:',
    label_size_short: 'SIZE:',
    label_your_team: 'YOUR TEAM',
    label_your_role: 'YOUR ROLE',
    label_team_blue: 'Blue',
    label_team_red: 'Red',
    label_role_outfield: 'Outfield',
    label_role_gk: 'Goalkeeper',
    btn_back: 'Back',
    btn_cancel: 'Cancel',
    btn_save: 'Save',
    btn_saving: 'Saving…',
    btn_close: 'Close',
    btn_refresh: 'Refresh',
    btn_update: 'Update',
    btn_join: 'Join',
    btn_kickoff: 'Kick Off!',
    btn_leave_lobby: 'Leave Lobby',
    btn_start_match: 'Start Match!',
    btn_copy_invite: '🔗 Copy Invite Link',
    btn_copied: 'Copied! ✓',
    btn_home_title: 'Main Menu',

    // Arenas
    arena_sokak: '🚗 Street',
    arena_halisaha: '🏟️ Turf Cage',
    arena_orman: '🌲 Forest',
    arena_random: '🎲 Random',
    arena_gercekci: '🏟️ Regulation Pitch',
    arena_desc_sokak: 'Asphalt street • Stone posts • Parked cars',
    arena_desc_halisaha: 'Striped turf • Wire fence cage • Night floodlights',
    arena_desc_orman: 'Natural grass • Tree posts • Forest clearing',
    arena_desc_random: 'Random arena each round',
    arena_rule_halisaha: 'Overhead net active — ball never goes out.',
    arena_rule_open: 'Solid sidelines • High goal-line exits restart from that GK (out) or the other GK (corner).',
    arena_rule_random: 'Random arena each round (each arena\'s rules apply).',
    arena_rule_gercekci: 'No walls • Throw-in, Goal Kick & Corner Kick active.',

    // Tournament Rules Mode
    tourn_rules_label: 'TOURNAMENT RULES',
    tourn_rules_normal: '⚡ Normal Mode',
    tourn_rules_realistic: '🏟️ Realistic Mode',

    // Training Setup
    train_title: '⚽ Training Mode',
    train_tip: 'AI teammates show their planned arrows during <b>PLAN!</b> Goalkeepers move live during both <b>PLAN!</b> and <b>PUSH!</b>',

    // Online Hub & Lobby
    online_title: '🌐 Normal Mode',
    online_nick_label: 'NICKNAME',
    online_nick_placeholder: 'Your name',
    online_join_label: 'JOIN BY ROOM CODE',
    online_host_label: 'HOST A NEW ROOM (YOUR BROWSER RUNS THE MATCH)',
    online_create_btn: '+ Create Room (Host)',
    online_tip: 'Direct browser-to-browser <b>WebRTC (PeerJS)</b> — use <b>Copy Invite Link</b> in the lobby to invite friends in one click.',
    lobby_title: 'Match Lobby',
    lobby_title_coop: 'Tournament Co-op Lobby',
    lobby_sub: 'Pick your team & role slot',
    lobby_sub_coop: 'Climb the Round of 16 together with friends!',
    lobby_room_code: 'ROOM CODE',
    lobby_your_name: 'YOUR NAME:',
    lobby_fill_bots: 'AI Bot Fill',
    lobby_blue_team: 'BLUE TEAM',
    lobby_red_team: 'RED TEAM',
    lobby_your_squad: 'YOUR SQUAD (CO-OP)',
    lobby_opponent_info: 'TOURNAMENT INFO',
    lobby_waiting_host: 'Waiting for host to start…',
    lobby_slot_bot: 'AI Bot (Open)',
    lobby_slot_open: 'Open Slot',
    lobby_kicked_msg: 'You were removed from the room.',
    lobby_kick_title: 'Remove {name} from room',
    lobby_start_tournament: '🏆 Start Tournament!',

    // Tournament Setup & Bracket
    tourn_setup_title: '🏆 Tournament Mode',
    tourn_team_name_label: 'TEAM NAME',
    tourn_team_name_placeholder: 'e.g. FC United',
    tourn_kit_label: 'TEAM KIT',
    tourn_play_mode_label: 'PLAY MODE',
    tourn_mode_solo: '🤖 Solo',
    tourn_mode_coop: '👥 Co-op Room',
    tourn_coop_join_label: 'JOIN CO-OP ROOM',
    tourn_start_solo: '🏆 Start Tournament',
    tourn_start_coop: '+ Host Co-op Tournament',
    tourn_round_r16: 'ROUND OF 16',
    tourn_round_qf: 'QUARTER-FINALS',
    tourn_round_sf: 'SEMI-FINALS',
    tourn_round_final: 'FINAL',
    tourn_trophy_sub: '16 TEAMS • KNOCKOUT',
    tourn_next_match: 'Next Match →',
    tourn_new_tournament: 'New Tournament',
    tourn_waiting_host: 'Waiting for host to start next match…',
    tourn_round_complete: 'Round complete • Next: {round}',
    tourn_eliminated_title: 'ELIMINATED — {round}',
    tourn_champion_title: '🏆 CHAMPION! — {team}',
    tourn_view_bracket: 'View Bracket',
    tourn_final_badge: 'FINAL',
    tourn_tbd: '—',
    tourn_ai_note: 'No draws allowed: if tied at 90’, Golden Goal sudden death decides it!',
    tourn_club_meta: '{team} • {arena} • {size}',

    // In-Match HUD
    hud_team_blue: 'BLUE',
    hud_team_red: 'RED',
    hud_turn: 'Turn {n}',
    hud_phase_plan: 'PLAN!',
    hud_phase_push: 'PUSH!',
    hud_phase_goal: 'GOAL!',
    hud_phase_halftime: 'HALF',
    hud_phase_gg: 'GOLDEN',
    hud_phase_end: 'FINAL!',
    hud_exit: '✕ Exit',
    hud_gfx_high: 'Graphics: High',
    hud_gfx_low: 'Graphics: Low',
    hud_fs_enter: '⛶ Fullscreen',
    hud_fs_exit: '⛶ Windowed',
    hud_fs_hint: 'Add to Home',
    hud_sound_on: '🔊 Sound',
    hud_sound_off: '🔇 Muted',
    hud_settings_aria: 'Settings',
    hud_strike_title: 'STRIKE POINT',
    hud_strike_center: 'Center',
    hud_strike_straight: 'Center • Straight',
    hud_strike_rl_curl: 'Right-to-Left Curl',
    hud_strike_lr_curl: 'Left-to-Right Curl',
    hud_strike_l_curl: 'Left Curl',
    hud_strike_r_curl: 'Right Curl',
    hud_strike_chip: 'Chip / Loft',
    hud_strike_low: 'Driven Low',
    hud_act_shoot: 'SHOOT',
    hud_act_pass: 'PASS',
    hud_act_dribble: 'DRIBBLE',
    hud_act_fts: '1-TOUCH SHOT',
    hud_act_move: 'MOVE',
    hud_ready: 'READY!',
    hud_ready_done: 'READY ✓',
    hud_pushing: '⚡ PUSHING…',
    hud_gk_pill: '🧤 KEEPER',
    hud_gk_hands_pill: '🧤 IN HANDS — PLAN PASS',
    hud_gk_feet_pill: '🦶 FEET — PASS/CLEAR',
    hud_gk_dive: 'DIVE!',
    hud_gk_jump: 'JUMP!',
    hud_gk_dive_label: 'DIVE',
    restart_out: 'GOAL KICK!',
    restart_corner: 'CORNER KICK!',
    restart_throw_in: 'THROW-IN!',
    restart_sub_gk: '{team} restarts from GK',
    restart_sub_throw: '{team} throw-in',
    restart_sub_corner: '{team} corner kick',
    hud_you: '★ YOU',
    hud_you_gk: '★ YOU • GK',

    // Splash Banners & End Screen
    splash_goal: 'GOAL!',
    splash_goal_team: '{team} SCORED!',
    splash_own_goal: '{team} • OWN GOAL',
    splash_assist_you: '🎯 ASSIST!',
    splash_assist_by: '🎯 Assist: {name}',
    splash_goal_by: 'Goal: {name}',
    splash_halftime: 'HALF TIME',
    splash_halftime_sub: 'Changing Ends!',
    splash_golden_goal: '⚡ GOLDEN GOAL!',
    splash_golden_goal_sub: 'Next goal wins!',
    splash_out_high: 'OUT!',
    splash_out_high_sub: 'Over the Bar',
    end_wins: '{team} WINS!',
    end_draw: 'DRAW!',
    end_rematch: 'Rematch',
    end_lobby: 'Lobby',
    end_waiting_host: 'Waiting for host…',

    // Portrait Rotate Overlay
    rotate_title: 'Rotate your phone to landscape for the best experience',
    rotate_sub: 'The game resumes automatically in landscape',

    // Character Modal
    char_title: '👕 My Character',
    char_drag_hint: 'Drag to rotate',
    char_guest_note: 'Sign in with Google to save permanently (preview stored locally).',
    char_hair_label: 'HAIR STYLE / CAP',
    char_glasses_label: 'GLASSES',
    char_hair_color_label: 'HAIR COLOR',
    char_skin_color_label: 'SKIN TONE',
    char_boot_color_label: 'BOOT COLOR',
    char_number_label: 'JERSEY NUMBER (1–99)',

    // Kit Voting Modal
    kit_title: '👕 Locker Room — Kit Vote',
    kit_sub_default: 'Pick your team kit',
    kit_sub_train: 'Pick your kit — opponents wear a contrasting kit',
    kit_sub_online: 'Vote for your team! Clashes resolve automatically.',
    kit_opp_label: 'Opponent Kit:',
    kit_start_btn: 'Kick Off',
    kit_online_wait: 'Match starts when voting ends…',
    kit_votes_count: '{n} votes',

    // Leaderboard Modal
    lb_title: '🏆 Global Leaderboard',
    lb_tab_goals: '⚽ Top Scorers',
    lb_tab_assists: '🎯 Top Assisters',
    lb_mode_total: '📊 Total',
    lb_mode_per_match: '📈 Per Match',
    lb_loading: 'Loading…',
    lb_empty: 'No players ranked yet. Finish a match to claim #1!',
    lb_empty_per_match: 'No players with at least 1 completed match yet.',
    lb_you_suffix: ' (You)',
    lb_abbr_g: 'G',
    lb_abbr_a: 'A',
    lb_abbr_m: 'M',
    lb_abbr_w: 'W',
    lb_reset_btn: '🗑️ Reset Leaderboard',
    lb_reset_confirm: 'Are you sure you want to reset the entire server leaderboard and all player stats?',
    lb_reset_confirm_yes: 'Yes, Reset',
    lb_reset_busy: 'Resetting…',
    lb_reset_success: 'Leaderboard reset ({n} players).',
    lb_reset_denied: 'Reset permission denied. Check Firestore security rules.',
    lb_reset_failed: 'Failed to reset leaderboard. Please try again.',
  },
};

let currentLang = (() => {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'en' ? 'en' : 'tr';
  } catch {
    return 'tr';
  }
})();

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === 'en' ? 'en' : 'tr';
  try {
    localStorage.setItem(LANG_KEY, currentLang);
  } catch {}
  document.documentElement.lang = currentLang;
  return currentLang;
}

export function t(key, params = null) {
  const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.tr;
  let str = dict[key] !== undefined ? dict[key] : TRANSLATIONS.tr[key] !== undefined ? TRANSLATIONS.tr[key] : key;
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function applyDomTranslations(root = document) {
  document.documentElement.lang = currentLang;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const key = el.getAttribute('data-i18n-html');
    if (key) el.innerHTML = t(key);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key));
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (key) el.setAttribute('aria-label', t(key));
  });
}
