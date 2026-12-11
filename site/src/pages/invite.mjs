/**
 * /invite (02/12/2026, docs/prod/LIEN_INVITATION.md): the page a single-use invite link opens,
 * https://asc3nd.app/invite#<token>. The token is in the fragment (never sent to a server, never in a log): the
 * script reads it, removes it from the address bar, checks it (POST /api/invite/check) and shows the sign-up form
 * (e-mail + password, the invite applied by itself), then the download. A team link (11/12/2026) adds the role picker:
 * coach, manager, analyst, starter, sub, a full role greyed out with « complet ». French only (the invites are French-speaking).
 * Every state is in the page, hidden until the script shows it; without script, the <noscript> text explains.
 */
import { esc } from '../lib/html.mjs'

/** One role of a team link (DECISIONS 10/12, last line): greyed with « complet » by the script when full. */
const roleChoice = (value, label) => `<label class="invite-role" data-role="${value}"><input type="radio" name="role" value="${value}"> <span>${label}</span> <span class="invite-role-full" hidden>complet</span></label>`

export function invitePage(c, ctx) {
  return {
    path: '/invite',
    title: 'Invitation — Ascend',
    description: "Tu es invité sur Ascend : crée ton compte et télécharge l'app.",
    noindex: true,
    bodyClass: 'is-legal',
    langSwitch: c.langSwitch,
    main: `<article class="legal invite wrap" data-invite>
      <h1>Tu es invité sur Ascend</h1>
      <p class="invite-lead">Ascend est en bêta privée. Quelqu'un t'a envoyé un lien personnel : crée ton compte, puis télécharge l'app.</p>
      <noscript><p>Cette page a besoin de JavaScript pour lire ton lien d'invitation. Active-le, puis rouvre le lien.</p></noscript>

      <p data-invite-state="checking" role="status">Vérification du lien…</p>
      <p data-invite-state="used" role="alert" hidden>Ce lien d'invitation a déjà été utilisé. Si c'est toi qui l'as utilisé, connecte-toi dans l'app avec ton e-mail et ton mot de passe.</p>
      <p data-invite-state="expired" role="alert" hidden>Ce lien a expiré. Demande un nouveau lien à la personne qui t'a invité.</p>
      <p data-invite-state="revoked" role="alert" hidden>Ce lien a été révoqué : il ne sert plus. Demande un nouveau lien à la personne qui t'a invité.</p>
      <p data-invite-state="full" role="alert" hidden>Cette équipe est complète : toutes les places du lien sont prises. Si tu dois la rejoindre, demande à son staff de t'inviter depuis l'app.</p>
      <p data-invite-state="invalid" role="alert" hidden>Ce lien d'invitation n'est pas valide. Vérifie que tu l'as copié en entier, ou demande-en un nouveau.</p>
      <p data-invite-state="unavailable" role="alert" hidden>Le service ne répond pas pour l'instant. Réessaie dans quelques minutes : ton lien reste valable.</p>

      <form class="invite-form" data-invite-form hidden novalidate>
        <label for="iv-email">E-mail</label>
        <input id="iv-email" name="email" type="email" autocomplete="email" required maxlength="254">
        <label for="iv-password">Mot de passe <span class="hint">(8 caractères minimum)</span></label>
        <input id="iv-password" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="72">
        <fieldset class="invite-roles" data-invite-roles hidden>
          <legend>Ton rôle dans l'équipe</legend>
          <div class="invite-role-group">
            <p class="invite-role-head">Staff</p>
            ${roleChoice('coach', 'Coach')}
            ${roleChoice('manager', 'Manager')}
            ${roleChoice('analyst', 'Analyste')}
          </div>
          <div class="invite-role-group">
            <p class="invite-role-head">Joueurs</p>
            ${roleChoice('starter', 'Joueur titulaire')}
            ${roleChoice('sub', 'Joueur sub')}
          </div>
          <p class="hint">7 joueurs au plus (dont 5 titulaires) et 3 membres du staff. Le premier coach devient owner du groupe.</p>
        </fieldset>
        <p class="form-status" data-invite-error role="alert" hidden></p>
        <button type="submit" class="btn btn-primary">Créer mon compte</button>
      </form>

      <div data-invite-state="confirm" hidden>
        <p role="status"><strong>Ton compte est créé. Confirme ton adresse.</strong> Un code vient de t'être envoyé par e-mail. Télécharge Ascend, choisis « Recevoir plutôt un code par e-mail », entre ton adresse, puis le code reçu : tu rejoins alors l'équipe avec le rôle choisi. Tu as 24 heures ; si le code a expiré, redemande-en un dans l'app.</p>
        <p><a class="btn btn-primary" data-download href="${esc(ctx.urls.download)}">Télécharger Ascend</a> <span class="ver">v<span data-version>${esc(ctx.release.version)}</span></span></p>
        <p><a href="${esc(ctx.webApp)}">Ouvrir l'app web</a></p>
      </div>

      <div data-invite-state="done" hidden>
        <p role="status"><strong>Ton compte est créé.</strong> Télécharge Ascend, puis connecte-toi avec ton e-mail et ton mot de passe.</p>
        <p><a class="btn btn-primary" data-download href="${esc(ctx.urls.download)}">Télécharger Ascend</a> <span class="ver">v<span data-version>${esc(ctx.release.version)}</span></span></p>
        <p><a href="${esc(ctx.webApp)}">Ouvrir l'app web</a></p>
      </div>
    </article>`,
  }
}
