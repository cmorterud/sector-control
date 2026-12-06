import type { Renderer } from "../rendering";
import type { Soldier, V3 } from "../simulation";
import type { ConnectionStats } from "./client";
import { saluteVisibleTicks, type RallyPoint, type Snapshot } from "./protocol";

export type LinkQuality = "good" | "fair" | "poor";
// Latency is input sent to input confirmed, so it runs ~30 ms above a plain ping.
export function linkQuality(latencyMs: number | undefined | null, jitterMs = 0, silentMs = 0): LinkQuality {
  if (silentMs > 500 || (latencyMs ?? 0) > 250 || jitterMs > 80) return "poor";
  if ((latencyMs ?? 0) > 150 || jitterMs > 35) return "fair";
  return "good";
}
const ms = (value: number | null | undefined) => value == null ? "–" : `${Math.round(value)} ms`;

/** Both players' connection: one line in the corner, a warning when it degrades. */
// Height above a tank's hull origin for a crewing teammate's marker.
export const teammateTankRoof = 3.4;
export function connectionText(stats: ConnectionStats, teammate: number | null, teammateConnected: boolean) {
  const mine = linkQuality(stats.latencyMs, stats.jitterMs, stats.silentMs);
  const theirs = teammateConnected ? linkQuality(teammate) : "poor";
  const quality: LinkQuality = mine === "poor" || theirs === "poor" ? "poor"
    : mine === "fair" || theirs === "fair" ? "fair" : "good";
  const line = `You ${ms(stats.latencyMs)} · Teammate ${teammateConnected ? ms(teammate) : "offline"}`;
  let warning = "";
  if (stats.silentMs > 500 && Number.isFinite(stats.silentMs)) warning = `No updates for ${(stats.silentMs / 1000).toFixed(1)} s`;
  else if (mine === "poor") warning = stats.jitterMs > 80 ? "Your connection is uneven" : "Your connection is slow";
  else if (teammateConnected && theirs === "poor") warning = "Teammate's connection is slow";
  return { line, warning, quality };
}
import { beckonDurationTicks, saluteActive } from "./salute";

export class CoopHud {
  private marker = document.createElement("div");
  private label = document.createElement("span");
  private arrow = document.createElement("b");
  private rally = document.createElement("div");
  private rallyLabel = document.createElement("span");
  private rallyArrow = document.createElement("b");
  private link = document.createElement("div");
  private salute = document.createElement("div");
  private ping = document.createElement("div");
  private pingLine = document.createElement("span");
  private pingWarning = document.createElement("b");
  private rec = document.createElement("div");

  constructor(root: HTMLElement) {
    this.marker.id = "coop-teammate";
    this.marker.hidden = true;
    this.marker.setAttribute("aria-hidden", "true");
    this.marker.append(this.label, this.arrow);
    this.rally.id = "coop-rally";
    this.rally.hidden = true;
    this.rally.setAttribute("aria-label", "Teammate regroup point");
    this.rally.append(this.rallyArrow, this.rallyLabel);
    this.link.id = "coop-connection";
    this.salute.id = "coop-salute";
    for (const notice of [this.link, this.salute]) {
      notice.className = "coop-notice";
      notice.hidden = true;
      notice.setAttribute("role", "status");
    }
    this.ping.id = "coop-ping";
    this.ping.hidden = true;
    this.ping.setAttribute("aria-live", "polite");
    this.ping.append(this.pingLine, this.pingWarning);
    this.rec.id = "coop-recording";
    this.rec.hidden = true;
    root.append(this.marker, this.rally, this.link, this.salute, this.ping, this.rec);
  }

  connection(stats: ConnectionStats | undefined, teammate: number | null, teammateConnected: boolean) {
    this.ping.hidden = !stats;
    if (!stats) return;
    const { line, warning, quality } = connectionText(stats, teammate, teammateConnected);
    if (this.pingLine.textContent !== line) this.pingLine.textContent = line;
    if (this.pingWarning.textContent !== warning) this.pingWarning.textContent = warning;
    this.pingWarning.hidden = !warning;
    if (this.ping.dataset.quality !== quality) this.ping.dataset.quality = quality;
  }

  status(message: string) { this.notice(this.link, message); }

  private recNoteUntil = 0;
  /** A profile recording for elapsedMs (src/coop/net-profile.ts), or none. */
  recording(elapsedMs: number | undefined) {
    if (performance.now() < this.recNoteUntil) return;
    this.rec.hidden = elapsedMs === undefined;
    if (elapsedMs === undefined) return;
    const seconds = Math.floor(elapsedMs / 1000);
    const text = `● Profiling ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} · F9 saves`;
    if (this.rec.textContent !== text) this.rec.textContent = text;
  }

  /** Says for a few seconds where the profile went. */
  recordingNote(text: string) {
    this.recNoteUntil = performance.now() + 8000;
    this.rec.hidden = false;
    this.rec.textContent = text;
    setTimeout(() => { if (performance.now() >= this.recNoteUntil) this.rec.hidden = true; }, 8100);
  }

  salutes(tick: number, localSeat: number, salutes: Snapshot["salutes"], active: boolean) {
    const other = 1 - localSeat;
    const [mine, theirs] = [salutes[localSeat], salutes[other]];
    const latest = Math.max(mine, theirs);
    if (!active || latest < 0 || tick - latest > saluteVisibleTicks) {
      this.notice(this.salute, "");
      return;
    }
    const exchanged = Math.min(mine, theirs) >= 0 && Math.abs(mine - theirs) <= saluteVisibleTicks;
    this.notice(this.salute, exchanged ? "Together · Hold the line!"
      : latest === mine ? "You · Hold the line!" : "Teammate · Hold the line!");
  }

  // tank: the one the teammate crews, if any. The marker rides on its roof
  // and names it, since the soldier inside can't be seen.
  draw(renderer: Renderer, player: Soldier, teammate: Soldier | undefined, tick: number, saluteAt: number,
    tank?: V3 & { name: string }) {
    this.marker.hidden = !teammate || teammate.hp <= 0;
    this.marker.toggleAttribute("data-saluting", !this.marker.hidden && saluteActive(saluteAt, tick));
    this.marker.toggleAttribute("data-tank", !this.marker.hidden && !!tank);
    if (this.marker.hidden || !teammate) return;
    if (tank) {
      const roof = { x: tank.x, y: tank.y + teammateTankRoof, z: tank.z };
      this.positionMarker(renderer, player, roof, renderer.project(roof), this.marker, this.label, this.arrow, `Teammate · in the ${tank.name}`);
    } else this.positionMarker(renderer, player, teammate, renderer.projectSoldier(teammate), this.marker, this.label, this.arrow, "Teammate");
  }

  drawRally(renderer: Renderer, player: Soldier, point: RallyPoint | null, tick: number) {
    this.rally.hidden = !point;
    if (!point) return;
    const pulse = Math.max(0, (tick - point.tick) / beckonDurationTicks);
    this.rally.toggleAttribute("data-pulsing", pulse < 1);
    if (pulse < 1) this.rally.style.setProperty("--rally-pulse", pulse.toFixed(3));
    const at = { ...point.at, y: point.at.y + .72 };
    this.positionMarker(renderer, player, at, renderer.project(at), this.rally, this.rallyLabel, this.rallyArrow, "◆ On me", true);
  }

  private positionMarker(renderer: Renderer, player: Soldier, target: V3, projected: V3,
    marker: HTMLElement, label: HTMLElement, indicator: HTMLElement, name: string, below = false) {
    const { x, y, z } = projected;
    const insetX = Math.min(90, innerWidth * .2), insetY = Math.min(80, innerHeight * .2);
    let left = x, top = y, arrow = "▼";
    if (z <= 0 || x < insetX || x > innerWidth - insetX) {
      const cameraRight = renderer.camera.right;
      const right = z > 0 ? x > innerWidth / 2 :
        cameraRight.x * (target.x - player.x) + cameraRight.z * (target.z - player.z) >= 0;
      left = right ? innerWidth - insetX : insetX;
      top = innerHeight * .44;
      arrow = right ? "▶" : "◀";
    } else if (y < insetY || y > innerHeight - insetY) {
      top = y < insetY ? insetY : innerHeight - insetY;
      arrow = y < insetY ? "▲" : "▼";
    }
    if (!Number.isFinite(left) || !Number.isFinite(top)) { marker.hidden = true; return; }
    const distance = Math.round(Math.hypot(target.x - player.x, target.z - player.z));
    const text = `${name} · ${distance} m`;
    if (label.textContent !== text) label.textContent = text;
    if (indicator.textContent !== arrow) indicator.textContent = arrow;
    marker.style.transform = `translate(${left}px, ${top}px) translate(-50%, ${below ? "0" : "-100%"})`;
  }

  private notice(element: HTMLElement, message: string) {
    element.hidden = !message;
    if (element.textContent !== message) element.textContent = message;
  }
}
