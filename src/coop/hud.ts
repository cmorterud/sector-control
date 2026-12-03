import type { Renderer } from "../rendering";
import type { Soldier, V3 } from "../simulation";
import { saluteVisibleTicks, type RallyPoint, type Snapshot } from "./protocol";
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
    root.append(this.marker, this.rally, this.link, this.salute);
  }

  status(message: string) { this.notice(this.link, message); }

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

  draw(renderer: Renderer, player: Soldier, teammate: Soldier | undefined, tick: number, saluteAt: number) {
    this.marker.hidden = !teammate || teammate.hp <= 0;
    this.marker.toggleAttribute("data-saluting", !this.marker.hidden && saluteActive(saluteAt, tick));
    if (this.marker.hidden || !teammate) return;
    this.positionMarker(renderer, player, teammate, renderer.projectSoldier(teammate), this.marker, this.label, this.arrow, "Teammate");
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
