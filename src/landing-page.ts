// The landing page as a page: the briefing that menu() paints (src/main.ts) is
// rearranged into the sections of a game's website under the live hero, and
// everything you choose before a match (side, kit, mode, settings, orders)
// moves into the deploy sheet that Deploy opens. Elements are moved, never
// rebuilt, so every control keeps the ids and handlers main.ts gave it.
import { battlefields } from "./battlefields";
import { mountFrontsMap, type FrontEntry } from "./fronts-map";

export interface LandingPageOptions {
  /** A returning soldier: the hero offers to carry on where they left off. */
  returning: boolean;
  /** The chosen kit's name, for the hero's Continue button. */
  kitName: () => string | undefined;
  battlefieldName: string;
  /** The monogram picture for the nav bar and footer. */
  monogram: string;
}

const sectionLinks: [string, string][] = [
  ["landing-briefing", "In the game"],
  ["landing-front", "The front"],
  ["landing-fields", "Battlefields"],
  ["landing-about", "About"],
];

const section = (id: string, eyebrow: string, title: string, lead = "") => {
  const s = document.createElement("section");
  s.className = "landing-section";
  s.id = id;
  s.setAttribute("aria-labelledby", `${id}-title`);
  s.innerHTML = `<div class="landing-section-head"><div class="eyebrow">${eyebrow}</div><h2 id="${id}-title"></h2>${lead ? `<p>${lead}</p>` : ""}</div>`;
  // Titles can come from the page's own text (the about article): set as text.
  s.querySelector("h2")!.textContent = title;
  return s;
};

export function arrangeLandingPage(panel: HTMLElement, options: LandingPageOptions) {
  if (panel.dataset.arranged) return null;
  panel.dataset.arranged = "1";
  const hero = panel.querySelector<HTMLElement>(".landing-hero")!;
  const take = <T extends Element>(selector: string) => panel.querySelector<T>(selector);

  // The deploy sheet: what to deploy as, then Begin.
  const sheet = document.createElement("div");
  sheet.className = "deploy-sheet";
  sheet.id = "deploy-sheet";
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-labelledby", "deploy-sheet-title");
  sheet.hidden = true;
  sheet.innerHTML = `<div class="deploy-sheet-scrim" data-close></div>
    <div class="deploy-sheet-card">
      <div class="deploy-sheet-head"><div><div class="eyebrow">DEPLOY TO</div><h2 id="deploy-sheet-title"></h2><a class="deploy-sheet-change" href="#landing-fields" data-close>Another battlefield</a></div><button type="button" class="deploy-sheet-close" data-close aria-label="Close">×</button></div>
      <div class="deploy-sheet-body"></div>
    </div>`;
  sheet.querySelector("#deploy-sheet-title")!.textContent = options.battlefieldName;
  const body = sheet.querySelector<HTMLElement>(".deploy-sheet-body")!;
  const card = sheet.querySelector<HTMLElement>(".deploy-sheet-card")!;
  for (const selector of [".side-choice", ".mode-choice", "#kit-slot", ".match-setup"]) {
    const el = take(selector);
    if (!el) continue;
    if (selector === ".mode-choice") body.insertAdjacentHTML("beforeend", `<div class="deploy-sheet-label">BATTLE</div>`);
    body.append(el);
  }
  const orders = take<HTMLElement>(".brief");
  if (orders) {
    const fold = document.createElement("details");
    fold.className = "deploy-orders";
    fold.innerHTML = `<summary>Read your orders</summary>`;
    orders.querySelector(".step-head")?.remove();
    fold.append(orders);
    body.append(fold);
  }
  const settings = take(".briefing-settings"), fine = take(".panel > .fine");
  if (settings) {
    const fold = document.createElement("details");
    fold.className = "deploy-settings";
    fold.innerHTML = `<summary>Controls, sound and graphics</summary>`;
    fold.append(settings);
    if (fine) fold.append(fine);
    body.append(fold);
  }
  const bar = take(".deploy-bar");
  if (bar) card.append(bar);

  // The page under the hero, in sections.
  const clips = take<HTMLElement>(".landing-features");
  if (clips) clips.classList.add("landing-section");
  const front = section("landing-front", "THE FRONT RIGHT NOW", "Every battle, by every player",
    "The War Office keeps the tally of the whole war, played by everyone, everywhere. Join a squad that has room, or raise your own.");
  for (const selector of [".war-office", ".squad-board"]) { const el = take(selector); if (el) front.append(el); }
  const fields = section("landing-fields", "THE FRONTS", "Choose where you fight",
    "From the Ypres salient to the Dardanelles, each battlefield is a real place on a real date, with the armies that fought there. Pick a pin and the battle at the top of the page becomes that one.");
  const cards = take(".map-choice");
  take("#battlefields")?.remove();
  if (cards) {
    // The map of the fronts picks the battlefield; the cards stay, folded, as the same choice in a list.
    const entries: FrontEntry[] = [];
    for (const card of Array.from(cards.querySelectorAll<HTMLElement>("[data-battlefield]"))) {
      const map = battlefields.find(m => m.id === card.dataset.battlefield);
      if (map) entries.push({ map, href: card.getAttribute("href") ?? undefined, current: card.getAttribute("aria-current") === "page" });
    }
    if (entries.length) fields.append(mountFrontsMap(entries, () => open(null)));
    const list = document.createElement("details");
    list.className = "fronts-list";
    list.innerHTML = `<summary>Every battlefield, as a list</summary>`;
    list.append(cards);
    if (matchMedia("(max-width: 700px)").matches) list.open = true;
    fields.append(list);
  }
  const record = take(".service-record");
  const service = record ? section("landing-service", "YOUR SERVICE", "Your war so far") : null;
  if (service && record) service.append(record);
  const aboutFold = take<HTMLDetailsElement>("details.about-game");
  const about = section("landing-about", "ABOUT THE GAME", aboutFold?.querySelector("summary h2")?.textContent?.trim() || "About");
  if (aboutFold) {
    const text = document.createElement("div");
    text.className = "landing-about-text";
    for (const child of Array.from(aboutFold.childNodes)) if (!(child instanceof HTMLElement && child.tagName === "SUMMARY")) text.append(child);
    about.append(text);
    aboutFold.remove();
  }
  const footer = document.createElement("div");
  footer.className = "landing-footer";
  footer.innerHTML = `<img src="${options.monogram}" alt="" width="40" height="40"><span>Bellum Magnum · a First World War shooter in your browser</span>`;
  for (const link of Array.from(hero.querySelectorAll<HTMLAnchorElement>(".hero-links a"))) {
    const copy = link.cloneNode(true) as HTMLAnchorElement;
    copy.className = "landing-footer-link";
    copy.textContent = link.classList.contains("training-link") ? "Training Grounds" : link.textContent;
    footer.append(copy);
  }
  const repository = about.querySelector<HTMLAnchorElement>('a[href*="github.com"]');
  if (repository) {
    const copy = document.createElement("a");
    copy.className = "landing-footer-link";
    copy.href = repository.href;
    copy.rel = "noopener";
    copy.textContent = "Source on GitHub";
    footer.append(copy);
  }

  // Whatever is left (a campaign chapter, the training menu) stays, after the battlefields.
  const leftovers = Array.from(panel.children).filter(el => el !== hero && el !== clips && !el.classList.contains("phone-notice") && !el.classList.contains("landing-section"));
  let after: Element = clips ?? hero;
  const place = (el: Element | null) => { if (el) { after.after(el); after = el; } };
  place(panel.querySelector(".phone-notice"));
  place(clips);
  place(front.children.length > 1 ? front : null);
  place(fields);
  for (const el of leftovers) if (el.isConnected && el.parentElement === panel && el.textContent?.trim()) place(el);
  place(service);
  place(about);
  place(footer);
  for (const el of leftovers) if (el.parentElement === panel && !el.textContent?.trim() && !el.querySelector("img,video,canvas")) el.remove();
  panel.append(sheet);

  // A bar along the top once the hero has scrolled away.
  const nav = document.createElement("div");
  nav.className = "landing-nav";
  nav.innerHTML = `<a class="landing-nav-mark" href="#top" aria-label="Back to the top"><img src="${options.monogram}" alt="" width="30" height="30"><span>BELLUM MAGNUM</span></a>
    <div class="landing-nav-links">${sectionLinks.filter(([id]) => panel.querySelector(`#${id}`)).map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}</div>
    <button type="button" class="landing-nav-deploy">Deploy <span aria-hidden="true">→</span></button>`;
  panel.prepend(nav);
  hero.id = "top";

  // Deploy opens the sheet; a returning soldier can carry straight on.
  let opener: HTMLElement | null = null;
  const open = (from: HTMLElement | null) => {
    opener = from;
    sheet.hidden = false;
    panel.classList.add("sheet-open");
    requestAnimationFrame(() => sheet.classList.add("open"));
    (sheet.querySelector<HTMLElement>(".side-tile.selected input, input[name=\"loadout\"]:checked, #primary") ?? card).focus({ preventScroll: true });
  };
  const close = () => {
    if (sheet.hidden) return;
    sheet.classList.remove("open");
    panel.classList.remove("sheet-open");
    sheet.hidden = true;
    opener?.focus({ preventScroll: true });
  };
  sheet.addEventListener("click", (e) => {
    const target = (e.target as Element).closest("[data-close]");
    if (!target) return;
    close();
    if (target instanceof HTMLAnchorElement) {
      e.preventDefault();
      panel.querySelector(target.getAttribute("href")!)?.scrollIntoView({ block: "start" });
    }
  });
  sheet.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); }
  });
  nav.querySelector<HTMLButtonElement>(".landing-nav-deploy")!.onclick = (e) => open(e.currentTarget as HTMLElement);
  return { open, close, sheet, nav };
}
