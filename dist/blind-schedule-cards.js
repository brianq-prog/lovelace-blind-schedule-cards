/*
 * Blind Schedule Cards v1.0.0
 * - custom:blind-timetable-card   edit monthly open/close timetables, rules and notes stored in input_text helpers
 * - custom:blind-plan-feature     card feature: next scheduled action with coloured rule pills
 * MIT licence. https://github.com/brianq-prog/lovelace-blind-schedule-cards
 */
const BSC_VERSION = '1.0.0';
const bscEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bscDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ------------------------------------------------------------------ timetable editor card */

const BTC_ROWS = ['Jan', 'Feb', 'Mar, before clocks change', 'Mar, after clocks change', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep',
  'Oct, before clocks change', 'Oct, after clocks change', 'Nov', 'Dec'];
const BTC_COLS = [['weekday_open', 'Weekday open'], ['weekday_close', 'Weekday close'], ['weekend_open', 'Weekend open'], ['weekend_close', 'Weekend close']];
const BTC_COND = { occupied: 'Room occupied', guests: 'Guests present', away: 'Away', holiday: 'Holiday', halloween: 'Halloween', christmas: 'Christmas' };
const BTC_DEFAULT_CONDS = ['guests', 'away', 'holiday', 'halloween', 'christmas'];
const BTC_OPTS = [['none', 'No change'], ['random', 'Randomise times'], ['late_close', 'Close at late-close time'], ['ignore_open', 'Ignore open times'], ['favourite', 'Close to Favourite']];
const BTC_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

class BlindTimetableCard extends HTMLElement {
  static getStubConfig() {
    return { schedules: [{ key: 'living_room', name: 'Living Room' }] };
  }

  setConfig(config) {
    if (!config || !Array.isArray(config.schedules) || !config.schedules.length) {
      throw new Error('Add a "schedules" list, for example: schedules: [{ key: living_room, name: Living Room }]');
    }
    for (const s of config.schedules) {
      if (!s || !s.key) throw new Error('Each schedule needs a "key" (the middle part of its helper entity IDs).');
    }
    this._config = { prefix: 'blinds_schedule_', ...config };
    this._schedules = config.schedules.map((s) => ({
      key: String(s.key), name: s.name || s.key, conds: Array.isArray(s.conditions) && s.conditions.length ? s.conditions : BTC_DEFAULT_CONDS, hint: s.hint || '',
    }));
    if (!this._schedules.some((s) => s.key === this._sel)) this._sel = this._schedules[0].key;
    this._dirty = false;
    this._msg = '';
    this._lastSig = null;
    if (this._hass) this.hass = this._hass;
  }

  getCardSize() { return 14; }
  getGridOptions() { return { columns: 'full', min_columns: 6 }; }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._wrap) this._build();
    if (this._dirty) { this._syncActive(); return; }
    const sig = this._sig();
    if (sig !== this._lastSig) { this._lastSig = sig; this._load(); this._render(); }
  }

  _eid(suffix, key = this._sel) { return `input_text.${this._config.prefix}${key}_${suffix}`; }
  _activeId(key = this._sel) { return `input_boolean.${this._config.prefix}${key}_active`; }
  _st(id) { const s = this._hass && this._hass.states[id]; return s ? s.state : ''; }
  _clean(v) { return v === 'unknown' || v === 'unavailable' ? '' : v; }
  _sched() { return this._schedules.find((s) => s.key === this._sel); }

  _sig() {
    return [this._sel, ...BTC_COLS.map(([c]) => this._st(this._eid(c))), this._st(this._eid('settings')), this._st(this._eid('notes')),
      ...this._schedules.map((s) => this._st(this._activeId(s.key)))].join('|');
  }

  _load() {
    const d = { cols: {}, settings: {}, notes: this._clean(this._st(this._eid('notes'))) };
    for (const [c] of BTC_COLS) {
      const parts = this._clean(this._st(this._eid(c))).split(',');
      d.cols[c] = BTC_ROWS.map((_, i) => (parts[i] || '').trim());
    }
    try { d.settings = JSON.parse(this._st(this._eid('settings')) || '{}') || {}; } catch (e) { d.settings = {}; }
    this._draft = d;
  }

  _todayRow() {
    const now = new Date();
    const summer = now.getTimezoneOffset() < new Date(now.getFullYear(), 0, 1).getTimezoneOffset();
    return [0, 1, summer ? 3 : 2, 4, 5, 6, 7, 8, 9, summer ? 10 : 11, 12, 13][now.getMonth()];
  }

  _build() {
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { --btc-line: var(--divider-color, rgba(127,127,127,.25)); --btc-accent: var(--primary-color); }
        ha-card { padding: 16px; }
        .tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
        .tab { font: inherit; font-size: 13px; padding: 6px 12px; border-radius: 16px; border: 1px solid var(--btc-line);
               background: transparent; color: var(--primary-text-color); cursor: pointer; }
        .tab[aria-selected="true"] { background: var(--btc-accent); border-color: var(--btc-accent); color: var(--text-primary-color, #fff); }
        .tab.off:not([aria-selected="true"]) { color: var(--secondary-text-color); border-style: dashed; }
        button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--btc-accent); outline-offset: 2px; }
        .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
        .head h3 { margin: 0; font-size: 18px; font-weight: 500; }
        .toggle { font: inherit; font-size: 13px; display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 16px;
                  border: 1px solid var(--btc-line); background: transparent; color: var(--primary-text-color); cursor: pointer; }
        .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--disabled-text-color, #999); }
        .toggle.on .dot { background: var(--success-color, #43a047); }
        .scroll { overflow-x: auto; }
        table { border-collapse: collapse; width: 100%; min-width: 520px; font-size: 13px; }
        th { text-align: left; font-weight: 500; color: var(--secondary-text-color); padding: 6px 8px; border-bottom: 1px solid var(--btc-line); }
        td { padding: 3px 8px; border-bottom: 1px solid var(--btc-line); }
        td.m { white-space: nowrap; color: var(--primary-text-color); }
        tr.now td { background: color-mix(in srgb, var(--btc-accent) 12%, transparent); }
        tr.now td.m::after { content: 'today'; margin-left: 8px; font-size: 11px; color: var(--btc-accent); }
        input[type=time] { font: inherit; width: 100%; min-width: 92px; padding: 4px 6px; border-radius: 6px; border: 1px solid var(--btc-line);
                           background: var(--card-background-color); color: var(--primary-text-color); box-sizing: border-box; }
        input.bad { border-color: var(--error-color, #db4437); }
        .row { display: flex; gap: 8px; flex-wrap: wrap; margin: 10px 0 18px; }
        .btn { font: inherit; font-size: 13px; padding: 7px 14px; border-radius: 8px; border: 1px solid var(--btc-line);
               background: transparent; color: var(--primary-text-color); cursor: pointer; }
        .btn.primary { background: var(--btc-accent); border-color: var(--btc-accent); color: var(--text-primary-color, #fff); }
        h4 { margin: 0 0 8px; font-size: 15px; font-weight: 500; }
        .rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px 16px; margin-bottom: 6px; }
        .rules label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--secondary-text-color); }
        select, textarea { font: inherit; font-size: 13px; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--btc-line);
                           background: var(--card-background-color); color: var(--primary-text-color); }
        textarea { width: 100%; box-sizing: border-box; min-height: 64px; resize: vertical; }
        .hint { font-size: 12px; color: var(--secondary-text-color); margin: 4px 0 16px; }
        .foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; border-top: 1px solid var(--btc-line); padding-top: 12px; }
        .msg { font-size: 13px; color: var(--secondary-text-color); }
        .msg.err { color: var(--error-color, #db4437); }
        .msg.ok { color: var(--success-color, #43a047); }
      </style>
      <ha-card><div class="wrap"></div></ha-card>`;
    this._wrap = root.querySelector('.wrap');
    this._wrap.addEventListener('click', (e) => this._onClick(e));
    this._wrap.addEventListener('input', (e) => this._onInput(e));
    this._wrap.addEventListener('change', (e) => this._onInput(e));
  }

  _render() {
    if (!this._wrap || !this._draft) return;
    const sch = this._sched();
    const d = this._draft;
    const active = this._st(this._activeId()) === 'on';
    const today = this._todayRow();
    const tabs = this._schedules.map((s) => {
      const on = this._st(this._activeId(s.key)) === 'on';
      return `<button class="tab${on ? '' : ' off'}" role="tab" aria-selected="${s.key === this._sel}" data-tab="${bscEsc(s.key)}">${bscEsc(s.name)}</button>`;
    }).join('');
    const rows = BTC_ROWS.map((label, i) => `<tr class="${i === today ? 'now' : ''}"><td class="m">${bscEsc(label)}</td>${
      BTC_COLS.map(([c, cl]) => {
        const v = d.cols[c][i];
        return `<td><input type="time" aria-label="${bscEsc(`${label} ${cl}`)}" data-c="${c}" data-r="${i}" value="${bscEsc(v)}" class="${BTC_TIME.test(v) ? '' : 'bad'}"></td>`;
      }).join('')}</tr>`).join('');
    const rules = sch.conds.filter((c) => BTC_COND[c]).map((c) => {
      const cur = d.settings[c] || 'none';
      const opts = BTC_OPTS.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('');
      return `<label>${BTC_COND[c]}<select data-cond="${c}">${opts}</select></label>`;
    }).join('');
    const title = this._config.title ? `<h3 style="margin:0 0 12px">${bscEsc(this._config.title)}</h3>` : '';
    this._wrap.innerHTML = `
      ${title}
      <div class="tabs" role="tablist" aria-label="Schedules">${tabs}</div>
      <div class="head">
        <h3>${bscEsc(sch.name)}</h3>
        <button class="toggle${active ? ' on' : ''}" data-act="toggle" aria-pressed="${active}"><span class="dot"></span><span class="tl">${active ? 'Schedule on' : 'Schedule off (manual)'}</span></button>
      </div>
      <div class="scroll"><table>
        <thead><tr><th>Month</th>${BTC_COLS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <div class="row"><button class="btn" data-act="copy">Copy weekday times to weekend</button></div>
      <h4>Rules</h4>
      <div class="rules">${rules}</div>
      <p class="hint">Randomise uses the random range. Close at late-close time uses the late-close setting.${sch.hint ? ` ${bscEsc(sch.hint)}` : ''}</p>
      <h4>Notes</h4>
      <textarea data-notes maxlength="255" aria-label="Notes">${bscEsc(d.notes)}</textarea>
      <p class="hint"><span class="cnt">${d.notes.length}</span>/255 characters</p>
      <div class="foot">
        <button class="btn primary" data-act="save">Save changes</button>
        <button class="btn" data-act="discard">Discard changes</button>
        <span class="msg ${this._msgClass || ''}">${bscEsc(this._msg)}</span>
      </div>`;
  }

  _syncActive() {
    const btn = this._wrap && this._wrap.querySelector('[data-act="toggle"]');
    if (!btn) return;
    const on = this._st(this._activeId()) === 'on';
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on);
    btn.querySelector('.tl').textContent = on ? 'Schedule on' : 'Schedule off (manual)';
  }

  _setMsg(text, cls = '') {
    this._msg = text; this._msgClass = cls;
    const el = this._wrap.querySelector('.msg');
    if (el) { el.textContent = text; el.className = `msg ${cls}`; }
  }

  _onInput(e) {
    const t = e.target;
    if (t.dataset.c) {
      this._draft.cols[t.dataset.c][Number(t.dataset.r)] = t.value;
      t.classList.toggle('bad', !BTC_TIME.test(t.value));
    } else if (t.dataset.cond) {
      this._draft.settings[t.dataset.cond] = t.value;
    } else if (t.hasAttribute('data-notes')) {
      this._draft.notes = t.value;
      const c = this._wrap.querySelector('.cnt'); if (c) c.textContent = t.value.length;
    } else return;
    this._dirty = true;
    this._setMsg('Unsaved changes');
  }

  async _onClick(e) {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      if (tab.dataset.tab === this._sel) return;
      if (this._dirty && !window.confirm('Discard unsaved changes to this schedule?')) return;
      this._sel = tab.dataset.tab; this._dirty = false; this._msg = '';
      this._lastSig = this._sig(); this._load(); this._render();
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    if (a === 'toggle') {
      await this._hass.callService('input_boolean', 'toggle', { entity_id: this._activeId() });
    } else if (a === 'copy') {
      this._draft.cols.weekend_open = [...this._draft.cols.weekday_open];
      this._draft.cols.weekend_close = [...this._draft.cols.weekday_close];
      this._dirty = true; this._msg = 'Unsaved changes'; this._msgClass = ''; this._render();
    } else if (a === 'discard') {
      this._dirty = false; this._msg = ''; this._lastSig = this._sig(); this._load(); this._render();
    } else if (a === 'save') {
      await this._save();
    }
  }

  async _save() {
    const d = this._draft;
    const bad = [];
    for (const [c, cl] of BTC_COLS) d.cols[c].forEach((v, i) => { if (!BTC_TIME.test(v)) bad.push(`${BTC_ROWS[i]} ${cl.toLowerCase()}`); });
    if (bad.length) { this._setMsg(`Enter a time for ${bad.length === 1 ? bad[0] : `${bad.length} empty or invalid cells`}.`, 'err'); return; }
    if (d.notes.length > 255) { this._setMsg('Notes are limited to 255 characters.', 'err'); return; }
    const settings = {};
    for (const c of this._sched().conds) if (BTC_COND[c]) settings[c] = d.settings[c] || 'none';
    try {
      for (const [c] of BTC_COLS) await this._hass.callService('input_text', 'set_value', { entity_id: this._eid(c), value: d.cols[c].join(',') });
      await this._hass.callService('input_text', 'set_value', { entity_id: this._eid('settings'), value: JSON.stringify(settings) });
      await this._hass.callService('input_text', 'set_value', { entity_id: this._eid('notes'), value: d.notes });
      this._dirty = false; this._lastSig = null;
      this._setMsg('Saved.', 'ok');
    } catch (err) {
      this._setMsg(`Couldn't save: ${err && err.message ? err.message : err}`, 'err');
    }
  }
}

/* ------------------------------------------------------------------ next-action card feature */

const BPF_COLORS = {
  manual: 'var(--amber-color, #ffc107)', 'manual open': 'var(--amber-color, #ffc107)', occupied: 'var(--indigo-color, #3f51b5)',
  guest: 'var(--purple-color, #9c27b0)', guests: 'var(--purple-color, #9c27b0)', away: 'var(--blue-color, #2196f3)',
  holiday: 'var(--teal-color, #009688)', halloween: 'var(--orange-color, #ff9800)', christmas: 'var(--red-color, #f44336)',
  paused: 'var(--grey-color, #9e9e9e)', 'dry run': 'var(--grey-color, #9e9e9e)',
};

class BlindPlanFeature extends HTMLElement {
  static getStubConfig() { return { type: 'custom:blind-plan-feature' }; }
  setConfig(config) { this._config = config || {}; this._sig = null; this._update(); }
  set hass(hass) { this._hass = hass; this._update(); }
  set context(ctx) { this._context = ctx; this._sig = null; this._update(); }
  set stateObj(s) { this._stateObj = s; this._update(); }

  _entity() {
    return (this._context && this._context.entity_id) || (this._stateObj && this._stateObj.entity_id) || '';
  }

  _planEntity() {
    if (this._config.plan_entity) return this._config.plan_entity;
    const ent = this._entity();
    if (!ent) return '';
    const suffix = this._config.strip_suffix === undefined ? '_status' : this._config.strip_suffix;
    let obj = ent.split('.')[1] || '';
    if (suffix && obj.endsWith(suffix)) obj = obj.slice(0, -suffix.length);
    return `input_text.${obj}_plan`;
  }

  _pill(label) {
    const key = label.toLowerCase().replace(/\s*±.*$/, '').trim();
    const custom = this._config.colors || {};
    const color = custom[key] || BPF_COLORS[key] || 'var(--secondary-text-color)';
    return `<span class="pill" style="--c:${bscEsc(color)}">${bscEsc(label)}</span>`;
  }

  _when(dt) {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const day = dt.slice(0, 10);
    const time = dt.slice(11, 16);
    if (day === bscDay(now)) return `${time} today`;
    if (day === bscDay(tomorrow)) return `${time} tomorrow`;
    return `${time} ${new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}`;
  }

  _update() {
    if (!this._hass || !this._config) return;
    const planId = this._planEntity();
    if (!planId) return;
    const st = this._hass.states[planId];
    const raw = st ? st.state : '';
    const dryId = this._config.dry_run_entity || 'input_boolean.blinds_dry_run';
    const dry = this._hass.states[dryId];
    const isDry = !!dry && dry.state === 'on';
    const sig = `${planId}|${raw}|${isDry}|${bscDay(new Date())}`;
    if (sig === this._sig) return;
    this._sig = sig;
    let pl = null;
    try { pl = JSON.parse(raw); } catch (e) { pl = null; }

    let text = '';
    const pills = [];
    const add = (t) => { const v = (t || '').trim(); if (v && !pills.includes(v)) pills.push(v); };
    if (!pl || !pl.st) {
      text = st ? 'No plan yet' : `Missing ${planId}`;
    } else if (pl.st === 'paused') {
      text = 'Schedule paused'; add('Paused');
    } else if (pl.st === 'inactive') {
      text = 'No schedule'; add('Manual');
    } else if (pl.st === 'none') {
      text = 'No times set';
    } else {
      const o = pl.om ? '' : (pl.o || '');
      const c = pl.c || '';
      let tags = '';
      if (o && (!c || o < c)) { text = `Opens ${this._when(o)}`; tags = pl.ot || ''; }
      else if (c) { text = `${pl.ca === 'favourite' ? 'To Favourite' : 'Closes'} ${this._when(c)}`; tags = pl.ct || ''; }
      if (isDry) add('Dry run');
      if (pl.om) { add('Manual open'); pl.om.split(',').forEach(add); }
      [tags, pl.ct || '', pl.ot || ''].join(',').split(',').forEach(add);
    }
    this._render(text, pills);
  }

  _render(text, pills) {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).innerHTML = `
        <style>
          :host { display: block; margin: var(--bpf-margin, -10px 0 -4px); }
          .row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-height: 22px; box-sizing: border-box;
                 padding: 0 2px 0 var(--bpf-indent, 44px); }
          .txt { font-size: 13px; font-weight: 500; color: var(--primary-text-color); margin-right: 2px; }
          .pill { font-size: 11px; font-weight: 600; line-height: 18px; padding: 1px 8px; border-radius: 999px; white-space: nowrap;
                  color: var(--c); background: color-mix(in srgb, var(--c) 18%, transparent);
                  border: 1px solid color-mix(in srgb, var(--c) 35%, transparent); }
        </style>
        <div class="row"></div>`;
    }
    const row = this.shadowRoot.querySelector('.row');
    if (this._config.indent !== undefined) row.style.paddingLeft = `${Number(this._config.indent) || 0}px`;
    row.setAttribute('aria-label', pills.length ? `${text}. ${pills.join(', ')}` : text);
    row.innerHTML = `${text ? `<span class="txt">${bscEsc(text)}</span>` : ''}${pills.map((p) => this._pill(p)).join('')}`;
  }
}

/* ------------------------------------------------------------------ registration */

if (!customElements.get('blind-timetable-card')) customElements.define('blind-timetable-card', BlindTimetableCard);
if (!customElements.get('blind-plan-feature')) customElements.define('blind-plan-feature', BlindPlanFeature);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'blind-timetable-card')) {
  window.customCards.push({ type: 'blind-timetable-card', name: 'Blind timetable editor', description: 'Edit monthly blind open/close timetables, rules and notes.', documentationURL: 'https://github.com/brianq-prog/lovelace-blind-schedule-cards' });
}
window.customCardFeatures = window.customCardFeatures || [];
if (!window.customCardFeatures.some((f) => f.type === 'blind-plan-feature')) {
  window.customCardFeatures.push({ type: 'blind-plan-feature', name: 'Blind next action', supported: (stateObj) => !!stateObj && stateObj.entity_id.startsWith('cover.'), configurable: false });
}
console.info(`%c BLIND-SCHEDULE-CARDS %c v${BSC_VERSION} `, 'color:#fff;background:#3f51b5;font-weight:600', 'color:#3f51b5;background:transparent');
