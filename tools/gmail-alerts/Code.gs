/**
 * Job Search – import des mails d'alerte (Free-Work, LinkedIn) dans les Repérages.
 *
 * Script Google Apps Script, exécuté par Google dans ton compte Gmail : il lit les
 * nouvelles alertes et les envoie à l'API (POST /api/captures/emails) avec un jeton
 * d'accès. Installation : voir README.md dans ce dossier.
 *
 * Propriétés du script (Paramètres du projet → Propriétés du script) :
 *   API_URL  adresse du site, ex. https://jobs.arnaudpourbaix.fr
 *   TOKEN    jeton créé dans Job Search → Paramètres → Extension navigateur
 */

/** Mails lus : expéditeurs pris en charge par l'API (Free-Work, offres d'emploi LinkedIn). */
const QUERY =
  'from:(jobs@free-work.com OR jobs-noreply@linkedin.com OR jobalerts-noreply@linkedin.com) newer_than:7d';
/** Date du dernier mail importé (propriété utilisateur, gérée par le script). */
const LAST_KEY = 'LAST_IMPORTED_AT';

/** Importe les alertes reçues depuis le dernier passage. Lancé toutes les heures. */
function importAlerts() {
  const props = PropertiesService.getScriptProperties();
  const apiUrl = (props.getProperty('API_URL') || '').replace(/\/+$/, '');
  const token = props.getProperty('TOKEN');
  if (!apiUrl || !token) {
    throw new Error('Renseigner API_URL et TOKEN dans les propriétés du script.');
  }
  const state = PropertiesService.getUserProperties();
  const last = Number(state.getProperty(LAST_KEY) || 0);

  // Mails après le dernier importé, du plus ancien au plus récent.
  const messages = GmailApp.search(QUERY, 0, 50)
    .flatMap((thread) => thread.getMessages())
    .filter((m) => m.getDate().getTime() > last)
    .sort((a, b) => a.getDate().getTime() - b.getDate().getTime());

  let offers = 0;
  for (const message of messages) {
    const res = UrlFetchApp.fetch(`${apiUrl}/api/captures/emails`, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: `Bearer ${token}` },
      payload: JSON.stringify({
        from: message.getFrom(),
        subject: message.getSubject(),
        body: message.getPlainBody(),
        html: lighten(message.getBody()),
      }),
      muteHttpExceptions: true,
    });
    const code = res.getResponseCode();
    if (code === 422) {
      // Mail du même expéditeur mais sans offre lisible (newsletter…) : on passe.
      console.warn(`Ignoré : ${message.getSubject()} — ${res.getContentText()}`);
    } else if (code >= 300) {
      // Erreur (API arrêtée, jeton révoqué…) : on s'arrête, reprise au prochain passage.
      throw new Error(`Envoi refusé (${code}) : ${res.getContentText()}`);
    } else {
      offers += JSON.parse(res.getContentText()).offers;
    }
    state.setProperty(LAST_KEY, String(message.getDate().getTime()));
  }
  console.log(`${messages.length} mail(s), ${offers} offre(s) envoyée(s).`);
}

/**
 * HTML allégé : sans en-tête, styles ni paramètres de suivi des liens (un mail LinkedIn
 * passe de 64 à 13 Ko). L'API n'y lit que le texte et les liens des offres.
 */
function lighten(html) {
  return html
    .replace(/<(head|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(
      /\s(style|class|valign|border|cellspacing|cellpadding|width|height|role|align|target|rel)="[^"]*"/gi,
      '',
    )
    .replace(/(href="[^"?]*)\?[^"]*"/gi, '$1"')
    .replace(/\s+/g, ' ')
    .slice(0, 90000);
}

/** À lancer une fois : importe toutes les heures. */
function install() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'importAlerts')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('importAlerts').timeBased().everyHours(1).create();
  console.log('Import programmé toutes les heures.');
}

/** Pour tout réimporter (7 derniers jours) au prochain passage. */
function reset() {
  PropertiesService.getUserProperties().deleteProperty(LAST_KEY);
}
