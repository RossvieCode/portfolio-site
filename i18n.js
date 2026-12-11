/* ==========================================================================
   I18N — English / French
   Markup:  data-i18n="key"              → element innerHTML
            data-i18n-attr="attr:key,…"  → attributes (aria-label, content…)
            data-wa                      → WhatsApp link, message in the active language
            data-views + data-date       → "169K views • Jan 11, 2026" (portfolio)
   Load before script.js so the page is already in the right language when
   animations (SplitText) measure the titles.
   ========================================================================== */
(() => {
  const WA_NUMBER = '250791207108';

  const STRINGS = {
    en: {
      'meta.title': 'Ocompos — Recording, Mixing & Mastering Engineer',
      'meta.desc': 'Ocompos records, mixes and masters rap and urban music for independent artists. Hear the before and after, then book your session on WhatsApp.',
      'skip': 'skip to content',
      'lang.label': 'Passer le site en français',

      'nav.work': 'Work',
      'nav.ab': 'Before/After',
      'nav.youtube': 'YouTube',
      'nav.services': 'Services',
      'nav.about': 'About',
      'nav.book': 'Book a session',
      'nav.bookShort': 'Book',
      'dock.book': 'Book a session',
      'menu.open': 'menu',
      'menu.close': 'close menu',

      'hero.title': 'Turning emotion <span class="highlight">into sound</span>',
      'hero.sub': 'Recording • Mix • Mastering',
      'hero.h1': 'Ocompos, recording, mix and mastering engineer',
      'hero.book': 'Book a session',
      'hero.listen': 'Hear my work',

      'sounds.title': 'selected work',
      'player.track': 'track',
      'sounds.youtube': 'Full playlist on YouTube',
      'player.by': 'Mixed & mastered by Ocompos',
      'player.prev': 'previous track',
      'player.next': 'next track',
      'player.play': 'play',
      'player.pause': 'pause',
      'player.seek': 'seek',
      'player.tracks': 'tracks',
      'player.choose': 'choose a track',
      'player.playing': 'playing',
      'player.paused': 'paused',
      'player.soon': 'coming soon',
      'player.empty': 'tracks coming soon',
      'player.emptyMeta': 'new releases are being added',

      'ab.title': 'hear the difference',
      'ab.before': 'Before',
      'ab.after': 'After',
      'ab.raw': 'RAW / ORIGINAL',
      'ab.final': 'MIXED / MASTERED',
      'ab.loading': 'loading…',
      'ab.unavailable': 'this comparison is not available yet',
      'ab.soon': 'soon',
      'ab.tracks': 'comparison tracks',
      'ab.version': 'version',



      'chain.title': 'from the booth to the release',
      'chain.rec.h': 'Rec',
      'chain.rec.p': 'In the studio, or send your stems',
      'chain.mix.h': 'Mix',
      'chain.mix.p': 'Every sound in its place',
      'chain.master.h': 'Master',
      'chain.master.p': 'Loud on any speaker',
      'chain.release.h': 'Release',
      'chain.release.p': 'Spotify, Apple Music, YouTube',

      'collab.title': 'they <span class="purple-italic">trusted me.</span>',

      'about.title': 'about me',
      'about.body': 'I’m Ocompos, a sound engineer working with rap and urban artists. My job is simple: make your record sound like the version you hear in your head. Clear vocals, weight in the low end, and a master that holds up next to anything on your playlist. Every session starts with listening to you: your references, your energy, your story.',

      'contact.title': 'ready to sound finished?',
      'contact.lead': 'Tell me about your project. Recording, mixing or mastering, it all starts with one message.',
      'contact.book': 'Book on WhatsApp',
      'contact.social': 'Social links',
      'newtab': '(opens in new tab)',

      'footer.copy': '© 2026 BYOCOMPOS. ALL RIGHTS RESERVED.',
      'wa.msg': 'Hi Ocompos 👋 I’d like to book a session.',

      'video.player': 'video player',
      'close': 'close',
      'cover.art': 'cover art',
      'card.video': 'play video: ',
      'card.cover': 'view cover: ',

      'pf.filters.all': 'all',
      'pf.filters.videos': 'videos',
      'pf.filters.cover': 'cover art',
      'pf.tag.video': 'music video',
      'pf.tag.cover': 'cover art',
      'pf.views': 'views',

      // Private listening room (listen.html)
      'listen.meta.title': 'Private listening room · Ocompos',
      'listen.meta.desc': 'An unreleased project, shared privately by Ocompos.',
      'listen.kicker': 'Private session',
      'listen.gate.title': 'Private listen',
      'listen.gate.lead': 'Enter your name and the 4-digit code you were sent.',
      'listen.gate.password': 'Code',
      'listen.gate.enter': 'Listen',
      'listen.gate.needName': 'Add your name first.',
      'listen.gate.needCode': 'Enter the project code.',
      'listen.gate.wrong': 'That code doesn’t open this project.',
      'listen.gate.tooMany': 'Too many tries. Wait 15 minutes, then try again.',
      'listen.gate.noProject': 'This link is missing its project. Check the link you were sent.',
      'listen.gate.noConfig': 'The listening room isn’t switched on yet.',
      'listen.gate.error': 'Something went wrong. Check your connection and try again.',
      'listen.gate.expired': 'Your session ended. Enter the code again.',
      'listen.name.label': 'Your name',
      'listen.loading': 'Opening…',
      'listen.tracks.one': '{n} track',
      'listen.tracks.many': '{n} tracks',
      'listen.play': 'Play',
      'listen.pause': 'Pause',
      'listen.prev': 'Previous track',
      'listen.next': 'Next track',
      'listen.seek': 'Position in the track',
      'listen.playTrack': 'Play {title}',
      'listen.save': 'Save {title}',
      'listen.unsave': 'Remove {title} from saved',
      'listen.download': 'Download {title}',
      'listen.commentsOn': 'Comments on {title}',
      'listen.comments': 'Comments',
      'listen.comments.empty': 'No comments yet.',
      'listen.comment.label': 'Your comment',
      'listen.comment.placeholder': 'Your thoughts…',
      'listen.comment.pin': 'Pin to {t}',
      'listen.comment.send': 'Send',
      'listen.comment.tooMany': 'Slow down a little, then send again.',
      'listen.comment.jump': 'Play from {t}',
      'listen.owner': 'Ocompos',
      'listen.you': 'you',
      'listen.notYou': 'Not {name}?',
      'listen.ownerPreview': 'Owner preview: your plays aren’t counted.',
      'listen.footer': 'Private link, please don’t share.',
      'listen.pickTrack': 'Pick a track',
      'listen.checking': 'Checking…',
      'listen.playAll': 'Play',
      'listen.resume': 'Resume',
      'listen.minutes': '{m} min',
      'listen.nowPlaying': 'Now playing · {project}',
      'listen.openPlayer': 'Open the player',
      'listen.closePlayer': 'Back to the project',
      'listen.commentHere': 'Comment at {t}',
      'listen.commentTrack': 'Comment on this track',
      'listen.toast.saved': 'Saved',
      'listen.toast.unsaved': 'Removed from saved',
      'listen.toast.sent': 'Comment sent',
      'listen.toast.welcome': 'Welcome, {name}',
      'listen.commentCount': '{n} comments',
      'listen.by': 'By {artist}',
      'listen.credit': 'Mix & master by Ocompos',
      'listen.shuffle': 'Shuffle',
      'listen.more': 'More',
      'listen.less': 'Less',
      'listen.about': '{artist}’s new project, before release. Headphones on, press play, and leave a comment at the exact moment that speaks to you.',
      'listen.total': '{tracks}, {m} min',
      'listen.options': 'More options for {title}',
      'listen.cancel': 'Cancel',
      'listen.saveShort': 'Add to favourites',
      'listen.unsaveShort': 'Remove from favourites',
      'listen.commentShort': 'Comment',
      'listen.downloadShort': 'Download',
      'listen.toComments': 'Go to comments',
      'listen.home': 'Ocompos portfolio',
      'listen.pf.title': 'Sound Engineer',
      'listen.pf.body': 'Turning emotion into sound. Recording, mix and mastering: hear the rest of the work, or tell me about your next track.',
      'listen.pf.cta': 'Portfolio',
      'listen.contact': 'Contact',
      'listen.unreleased': 'Unreleased',
      'listen.queue': 'Queue',
      'listen.queue.mine': 'Your queue',
      'listen.queue.next': '{project}',
      'listen.queue.empty': 'Tap + on a song to line it up here. Your queue stays saved for next time.',
      'listen.queue.clear': 'Clear',
      'listen.queue.add': 'Add to queue',
      'listen.queue.remove': 'Remove from queue',
      'listen.queue.addT': 'Add {title} to your queue',
      'listen.queue.removeT': 'Remove {title} from your queue',
      'listen.queue.added': 'Added to your queue',
      'listen.queue.removed': 'Removed from your queue',
      'listen.queue.cleared': 'Queue cleared',
      'listen.queue.inQueue': 'In your queue',
      'listen.reorder': 'Reorder',
      'listen.reorder.done': 'Done',
      'listen.reorder.reset': 'Original order',
      'listen.reorder.resetDone': 'Back to the original order',
      'listen.reorder.hint': 'Drag to put your favourites first',
      'listen.reorder.move': 'Move {title}',
      'listen.reorder.moved': '{title}: now number {n}',
      'listen.reorder.saved': 'Your order is saved',
      'listen.optionsShort': 'More options',
      'listen.youtube': 'Ocompos on YouTube',
      'listen.close': 'Close',
      'listen.wa.msg': 'Hi Ocompos, I just listened to “{project}”.'
    },

    fr: {
      'meta.title': 'Ocompos — Ingénieur du son : enregistrement, mix & mastering',
      'meta.desc': 'Ocompos enregistre, mixe et masterise le rap et les musiques urbaines des artistes indépendants. Écoute l’avant/après, puis réserve ta session sur WhatsApp.',
      'skip': 'aller au contenu',
      'lang.label': 'Switch the site to English',

      'nav.work': 'Sons',
      'nav.ab': 'Avant/Après',
      'nav.youtube': 'YouTube',
      'nav.services': 'Services',
      'nav.about': 'À propos',
      'nav.book': 'Réserver une session',
      'nav.bookShort': 'Réserver',
      'dock.book': 'Réserver une session',
      'menu.open': 'menu',
      'menu.close': 'fermer le menu',

      'hero.title': 'Transformer l’émotion <span class="highlight">en son</span>',
      'hero.sub': 'Enregistrement • Mix • Mastering',
      'hero.h1': 'Ocompos, ingénieur d’enregistrement, de mix et de mastering',
      'hero.book': 'Réserver une session',
      'hero.listen': 'Écouter mes sons',

      'sounds.title': 'sélection',
      'player.track': 'titre',
      'sounds.youtube': 'La playlist sur YouTube',
      'player.by': 'Mixé & masterisé par Ocompos',
      'player.prev': 'titre précédent',
      'player.next': 'titre suivant',
      'player.play': 'lecture',
      'player.pause': 'pause',
      'player.seek': 'position',
      'player.tracks': 'titres',
      'player.choose': 'choisir un titre',
      'player.playing': 'lecture de',
      'player.paused': 'en pause',
      'player.soon': 'bientôt disponible',
      'player.empty': 'titres bientôt disponibles',
      'player.emptyMeta': 'de nouvelles sorties arrivent',

      'ab.title': 'entends la différence',
      'ab.before': 'Avant',
      'ab.after': 'Après',
      'ab.raw': 'BRUT / ORIGINAL',
      'ab.final': 'MIXÉ / MASTERISÉ',
      'ab.loading': 'chargement…',
      'ab.unavailable': 'cette comparaison arrive bientôt',
      'ab.soon': 'bientôt',
      'ab.tracks': 'titres à comparer',
      'ab.version': 'version',



      'chain.title': 'de la cabine à la sortie',
      'chain.rec.h': 'Rec',
      'chain.rec.p': 'En studio, ou envoie tes pistes',
      'chain.mix.h': 'Mix',
      'chain.mix.p': 'Chaque son à sa place',
      'chain.master.h': 'Master',
      'chain.master.p': 'Puissant sur toutes les enceintes',
      'chain.release.h': 'Sortie',
      'chain.release.p': 'Spotify, Apple Music, YouTube',

      'collab.title': 'ils m’ont fait <span class="purple-italic">confiance.</span>',

      'about.title': 'qui suis-je ?',
      'about.body': 'Je suis Ocompos, ingénieur du son au service des artistes rap et urbains. Mon rôle est simple : faire sonner ton morceau comme la version que tu entends dans ta tête. Une voix claire, du poids dans les basses, et un master qui tient face à n’importe quel titre de ta playlist. Chaque session commence par l’écoute : tes références, ton énergie, ton histoire.',

      'contact.title': 'prêt à finaliser ton son ?',
      'contact.lead': 'Parle-moi de ton projet. Enregistrement, mix ou mastering : tout commence par un message.',
      'contact.book': 'Réserver sur WhatsApp',
      'contact.social': 'Réseaux sociaux',
      'newtab': '(nouvel onglet)',

      'footer.copy': '© 2026 BYOCOMPOS. TOUS DROITS RÉSERVÉS.',
      'wa.msg': 'Salut Ocompos 👋 je voudrais réserver une session.',

      'video.player': 'lecteur vidéo',
      'close': 'fermer',
      'cover.art': 'pochette',
      'card.video': 'lire la vidéo : ',
      'card.cover': 'voir la pochette : ',

      'pf.filters.all': 'tout',
      'pf.filters.videos': 'clips',
      'pf.filters.cover': 'pochettes',
      'pf.tag.video': 'clip',
      'pf.tag.cover': 'pochette',
      'pf.views': 'vues',

      // Session d'écoute privée (listen.html)
      'listen.meta.title': 'Session d’écoute privée · Ocompos',
      'listen.meta.desc': 'Un projet inédit, partagé en privé par Ocompos.',
      'listen.kicker': 'Session privée',
      'listen.gate.title': 'Écoute privée',
      'listen.gate.lead': 'Entre ton nom et le code à 4 chiffres qu’on t’a envoyé.',
      'listen.gate.password': 'Code',
      'listen.gate.enter': 'Écouter',
      'listen.gate.needName': 'Ajoute d’abord ton nom.',
      'listen.gate.needCode': 'Entre le code du projet.',
      'listen.gate.wrong': 'Ce code n’ouvre pas ce projet.',
      'listen.gate.tooMany': 'Trop d’essais. Attends 15 minutes, puis réessaie.',
      'listen.gate.noProject': 'Il manque le projet dans ce lien. Vérifie le lien qu’on t’a envoyé.',
      'listen.gate.noConfig': 'La session d’écoute n’est pas encore activée.',
      'listen.gate.error': 'Un souci est survenu. Vérifie ta connexion et réessaie.',
      'listen.gate.expired': 'Ta session a expiré. Entre à nouveau le code.',
      'listen.name.label': 'Ton nom',
      'listen.loading': 'Ouverture…',
      'listen.tracks.one': '{n} titre',
      'listen.tracks.many': '{n} titres',
      'listen.play': 'Lecture',
      'listen.pause': 'Pause',
      'listen.prev': 'Titre précédent',
      'listen.next': 'Titre suivant',
      'listen.seek': 'Position dans le titre',
      'listen.playTrack': 'Écouter {title}',
      'listen.save': 'Enregistrer {title}',
      'listen.unsave': 'Retirer {title} des enregistrés',
      'listen.download': 'Télécharger {title}',
      'listen.commentsOn': 'Commentaires sur {title}',
      'listen.comments': 'Commentaires',
      'listen.comments.empty': 'Aucun commentaire.',
      'listen.comment.label': 'Ton commentaire',
      'listen.comment.placeholder': 'Ton avis…',
      'listen.comment.pin': 'Épingler à {t}',
      'listen.comment.send': 'Envoyer',
      'listen.comment.tooMany': 'Doucement, puis renvoie.',
      'listen.comment.jump': 'Écouter à partir de {t}',
      'listen.owner': 'Ocompos',
      'listen.you': 'toi',
      'listen.notYou': 'Tu n’es pas {name} ?',
      'listen.ownerPreview': 'Aperçu propriétaire : tes écoutes ne sont pas comptées.',
      'listen.footer': 'Lien privé, merci de ne pas le partager.',
      'listen.pickTrack': 'Choisis un titre',
      'listen.checking': 'Vérification…',
      'listen.playAll': 'Écouter',
      'listen.resume': 'Reprendre',
      'listen.minutes': '{m} min',
      'listen.nowPlaying': 'En écoute · {project}',
      'listen.openPlayer': 'Ouvrir le lecteur',
      'listen.closePlayer': 'Retour au projet',
      'listen.commentHere': 'Commenter à {t}',
      'listen.commentTrack': 'Commenter ce titre',
      'listen.toast.saved': 'Ajouté à tes favoris',
      'listen.toast.unsaved': 'Retiré de tes favoris',
      'listen.toast.sent': 'Commentaire envoyé',
      'listen.toast.welcome': 'Bienvenue, {name}',
      'listen.commentCount': '{n} commentaires',
      'listen.by': 'By {artist}',
      'listen.credit': 'Mix & master by Ocompos',
      'listen.shuffle': 'Lecture aléatoire',
      'listen.more': 'Plus',
      'listen.less': 'Moins',
      'listen.about': 'Le nouveau projet de {artist}, avant sa sortie. Mets un casque, lance l’écoute et laisse un commentaire au moment précis qui te parle.',
      'listen.total': '{tracks}, {m} min',
      'listen.options': 'Plus d’options pour {title}',
      'listen.cancel': 'Annuler',
      'listen.saveShort': 'Ajouter aux favoris',
      'listen.unsaveShort': 'Retirer des favoris',
      'listen.commentShort': 'Commenter',
      'listen.downloadShort': 'Télécharger',
      'listen.toComments': 'Aller aux commentaires',
      'listen.home': 'Portfolio Ocompos',
      'listen.pf.title': 'Sound Engineer',
      'listen.pf.body': 'Transformer l’émotion en son. Enregistrement, mix et mastering : écoute le reste du travail, ou parle-moi de ton prochain son.',
      'listen.pf.cta': 'Portfolio',
      'listen.contact': 'Contacter',
      'listen.unreleased': 'Inédit',
      'listen.queue': 'File d\'attente',
      'listen.queue.mine': 'Ta file d\'attente',
      'listen.queue.next': '{project}',
      'listen.queue.empty': 'Touche + sur un titre pour le mettre ici. Ta file reste enregistrée pour la prochaine fois.',
      'listen.queue.clear': 'Vider',
      'listen.queue.add': 'Ajouter à la file d\'attente',
      'listen.queue.remove': 'Retirer de la file d\'attente',
      'listen.queue.addT': 'Ajouter {title} à ta file d\'attente',
      'listen.queue.removeT': 'Retirer {title} de ta file d\'attente',
      'listen.queue.added': 'Ajouté à ta file d\'attente',
      'listen.queue.removed': 'Retiré de ta file d\'attente',
      'listen.queue.cleared': 'File d\'attente vidée',
      'listen.queue.inQueue': 'Dans ta file d\'attente',
      'listen.reorder': 'Réorganiser',
      'listen.reorder.done': 'OK',
      'listen.reorder.reset': 'Ordre d’origine',
      'listen.reorder.resetDone': 'Retour à l’ordre d’origine',
      'listen.reorder.hint': 'Glisse tes préférés en haut',
      'listen.reorder.move': 'Déplacer {title}',
      'listen.reorder.moved': '{title} : maintenant numéro {n}',
      'listen.reorder.saved': 'Ton ordre est enregistré',
      'listen.optionsShort': 'Plus d’options',
      'listen.youtube': 'Ocompos sur YouTube',
      'listen.close': 'Fermer',
      'listen.wa.msg': 'Salut Ocompos, je viens d’écouter « {project} ».'
    }
  };

  const KEY = 'ocompos-lang';
  const read = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const save = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* private mode */ } };

  const initial = () => {
    // ?lang=fr / ?lang=en wins: it is what the hreflang links and shared URLs point at.
    try {
      const q = new URLSearchParams(location.search).get('lang');
      if (q && STRINGS[q]) return q;
    } catch (e) { /* old browser */ }
    const saved = read();
    if (saved && STRINGS[saved]) return saved;
    // <html data-i18n-default="en">: the page's own first language (English on every page).
    const pageDefault = document.documentElement.dataset.i18nDefault;
    if (pageDefault && STRINGS[pageDefault]) return pageDefault;
    const nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    return nav.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  };

  let lang = initial();
  const t = (key, fallback) => (STRINGS[lang] && STRINGS[lang][key]) ?? STRINGS.en[key] ?? fallback ?? key;

  const fmtDate = (iso) => {
    const d = new Date(iso + 'T12:00:00');
    if (isNaN(d)) return iso;
    return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US',
      { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
  };

  // Titles split into words by GSAP SplitText must be reverted before their
  // text changes, then split again (script.js exposes window.__splitTitle).
  const setHTML = (el, html) => {
    if (el.innerHTML === html) return;
    const split = el.__split;
    if (split) { split.revert(); el.__split = null; }
    el.innerHTML = html;
    if (split && window.__splitTitle) window.__splitTitle(el);
  };

  const apply = () => {
    const root = document.documentElement;
    root.lang = lang;
    root.dataset.lang = lang;

    // <html data-i18n-page="listen"> → listen.meta.title / listen.meta.desc
    const page = root.dataset.i18nPage ? root.dataset.i18nPage + '.meta.' : 'meta.';
    document.title = t(page + 'title');
    document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]')
      .forEach(m => m.setAttribute('content', t(page + 'desc')));

    document.querySelectorAll('[data-i18n]').forEach(el => setHTML(el, t(el.dataset.i18n)));

    document.querySelectorAll('[data-i18n-attr]').forEach(el => {
      el.dataset.i18nAttr.split(',').forEach(pair => {
        const [attr, key] = pair.split(':').map(s => s.trim());
        if (attr && key) el.setAttribute(attr, t(key));
      });
    });

    document.querySelectorAll('[data-wa]').forEach(a => {
      a.href = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(t('wa.msg'));
    });

    document.querySelectorAll('[data-views][data-date]').forEach(el => {
      el.textContent = el.dataset.views + ' ' + t('pf.views') + ' • ' + fmtDate(el.dataset.date);
    });

    document.querySelectorAll('.lang-toggle').forEach(btn => {
      btn.setAttribute('aria-label', t('lang.label'));
      btn.querySelectorAll('[data-lang]').forEach(s =>
        s.classList.toggle('is-active', s.dataset.lang === lang));
    });

    document.dispatchEvent(new CustomEvent('langchange', { detail: { lang } }));
  };

  const setLang = (next) => {
    if (!STRINGS[next] || next === lang) return;
    lang = next;
    save(lang);
    apply();
  };

  window.i18n = { t, apply, setLang, get lang() { return lang; } };

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.lang-toggle');
    if (btn) setLang(lang === 'fr' ? 'en' : 'fr');
  });

  apply();
})();
