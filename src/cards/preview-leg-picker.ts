import { HomeAssistant } from "../types";

interface Movement {
  airport?: { iata?: string; city?: string; name?: string; tz_short?: string };
  scheduled_local?: string;
  estimated_local?: string;
  actual_local?: string;
}

interface Leg {
  id: string;
  ready: boolean;
  error?: string;
  flight: { dep?: Movement; arr?: Movement };
}

interface Preview {
  preview_id?: string;
  legs?: Leg[];
  selected_leg_ids?: string[];
  error?: string;
}

export class FlightStatusTrackerPreviewLegPicker extends HTMLElement {
  private _hass?: HomeAssistant;
  private preview?: Preview;
  private pending = false;
  private error = "";

  setConfig(_config: Record<string, unknown>): void {}

  connectedCallback(): void {
    this.render();
  }

  set hass(hass: HomeAssistant | undefined) {
    this._hass = hass;
    const entity = hass?.states["sensor.flight_status_tracker_add_preview"];
    const preview = entity?.attributes.preview as Preview | undefined;
    if (this.preview === preview) return;
    if (this.preview?.preview_id !== preview?.preview_id) this.error = "";
    this.preview = preview;
    this.render();
  }

  get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  getCardSize(): number {
    return this.preview?.legs?.length ? this.preview.legs.length + 1 : 0;
  }

  private async select(legId: string, checked: boolean, restoreFocus: boolean): Promise<void> {
    const previewId = this.preview?.preview_id;
    if (!previewId || !this._hass || this.pending) return;
    const selected = new Set(this.preview?.selected_leg_ids);
    if (checked) selected.add(legId);
    else selected.delete(legId);

    this.pending = true;
    this.error = "";
    this.render();
    try {
      await this._hass.callService("flight_status_tracker", "select_preview_legs", {
        preview_id: previewId,
        leg_ids: [...selected],
      });
    } catch (error) {
      this.error = error instanceof Error ? error.message : "Could not select the flight leg.";
    } finally {
      this.pending = false;
      this.render();
      if (restoreFocus && this.preview?.preview_id === previewId) {
        this.querySelector<HTMLInputElement>(`input[data-leg-id="${CSS.escape(legId)}"]`)?.focus();
      }
    }
  }

  private render(): void {
    const legs = this.preview?.legs;
    this.style.display = legs?.length ? "" : "none";
    this.replaceChildren();
    if (!legs?.length) return;

    const card = document.createElement("ha-card");
    card.style.padding = "16px";
    const choices = document.createElement("fieldset");
    choices.style.cssText = "border:0;margin:0;padding:0;min-width:0";
    const heading = document.createElement("legend");
    heading.textContent = "Choose one or more flight legs";
    heading.style.cssText = "font-weight:600;margin-bottom:8px";
    choices.append(heading);
    const selected = new Set(this.preview?.selected_leg_ids);

    for (const leg of legs) {
      const row = document.createElement("label");
      row.style.cssText = "display:flex;align-items:center;gap:12px;padding:8px 0";
      const checked = document.createElement("input");
      checked.type = "checkbox";
      checked.checked = selected.has(leg.id);
      checked.disabled = !leg.ready || this.pending;
      checked.dataset.legId = leg.id;
      checked.addEventListener("change", () => {
        void this.select(leg.id, checked.checked, document.activeElement === checked);
      });

      const detail = document.createElement("span");
      const from = leg.flight.dep?.airport;
      const to = leg.flight.arr?.airport;
      const fromName = from?.city || from?.name || from?.iata || "Unknown airport";
      const toName = to?.city || to?.name || to?.iata || "Unknown airport";
      const route = document.createElement("strong");
      route.textContent = `${fromName}${from?.iata && from.iata !== fromName ? ` (${from.iata})` : ""} → ${toName}${to?.iata && to.iata !== toName ? ` (${to.iata})` : ""}`;
      const time = document.createElement("div");
      const dep = leg.flight.dep;
      const local = dep?.scheduled_local || dep?.estimated_local || dep?.actual_local;
      const clock = local?.match(/[T ](\d{2}:\d{2})/)?.[1];
      const timeZone = dep?.airport?.tz_short;
      const estimated = !dep?.scheduled_local && Boolean(dep?.estimated_local);
      time.textContent = leg.error || (
        clock ? `${estimated ? "Estimated " : ""}${clock}${timeZone ? ` ${timeZone}` : ""}` : "Departure time unavailable"
      );
      time.style.color = "var(--secondary-text-color)";
      detail.append(route, time);
      row.append(checked, detail);
      choices.append(row);
    }

    card.append(choices);
    if (this.error || (this.preview?.selected_leg_ids?.length !== 1 && this.preview?.error)) {
      const warning = document.createElement("div");
      warning.setAttribute("role", "alert");
      warning.style.cssText = "margin-top:8px;color:var(--error-color)";
      warning.textContent = this.error || this.preview?.error || "";
      card.append(warning);
    }
    this.append(card);
  }
}

if (!customElements.get("flight-status-tracker-preview-leg-picker")) {
  customElements.define("flight-status-tracker-preview-leg-picker", FlightStatusTrackerPreviewLegPicker);
}
