/**
 * /invite (02/12/2026, docs/prod/LIEN_INVITATION.md): the page a single-use invite link opens,
 * https://asc3nd.app/invite#<token>. The token is in the fragment (never sent to a server, never in a log): the
 * script reads it, removes it from the address bar, checks it (POST /api/invite/check) and shows the sign-up form
 * (e-mail + password, the invite applied by itself), then the download. French only (the invites are French-speaking).
 * Every state is in the page, hidden until the script shows it; without script, the <noscript> text explains.
 */
import { esc } from '../lib/html.mjs'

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
      <p data-invite-state="invalid" role="alert" hidden>Ce lien d'invitation n'est pas valide. Vérifie que tu l'as copié en entier, ou demande-en un nouveau.</p>
      <p data-invite-state="unavailable" role="alert" hidden>Le service ne répond pas pour l'instant. Réessaie dans quelques minutes : ton lien reste valable.</p>

      <!-- 10/12/2026 (Cyber IP1): a team link. Shown with the form, before the account exists. -->
      <aside class="invite-team" data-invite-team role="note" hidden>
        <strong>Ce lien te fait rejoindre une équipe</strong>
        <p>Ton compte rejoindra le groupe de ton équipe. Pendant la bêta, l'équipe Ascend qui a créé ce groupe y reste avec un accès staff : elle voit ce que tu partages avec le staff (bien-être, reviews et notes). Tu choisis ce que tu partages dans l'app, et le propriétaire du groupe peut la retirer.</p>
      </aside>

      <form class="invite-form" data-invite-form hidden novalidate>
        <label for="iv-email">E-mail</label>
        <input id="iv-email" name="email" type="email" autocomplete="email" required maxlength="254">
        <label for="iv-password">Mot de passe <span class="hint">(8 caractères minimum)</span></label>
        <input id="iv-password" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="72">
        <p class="form-status" data-invite-error role="alert" hidden></p>
        <button type="submit" class="btn btn-primary">Créer mon compte</button>
      </form>

      <div data-invite-state="done" hidden>
        <p role="status"><strong>Ton compte est créé.</strong> Télécharge Ascend, puis connecte-toi avec ton e-mail et ton mot de passe.</p>
        <p><a class="btn btn-primary" data-download href="${esc(ctx.urls.download)}">Télécharger Ascend</a> <span class="ver">v<span data-version>${esc(ctx.release.version)}</span></span></p>
        <p><a href="${esc(ctx.webApp)}">Ouvrir l'app web</a></p>
      </div>
    </article>`,
  }
}
