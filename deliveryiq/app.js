// DeliveryIQ: an interactive prototype of a technology PMO and governance tool.
// Everything is sample data held in memory. A refresh or "Start over" resets it.
//
// The whole thing is three parts:
//   1. DATA    the sample projects
//   2. RULES   pure functions that work out schedule, money and health
//   3. SCREEN  draws the selected project and handles clicks
(() => {
  const root = document.querySelector('#deliveryiq');
  if (!root) return;

  // 1. DATA -------------------------------------------------------------------

  // Weeks are counted from this Monday. TODAY_WEEK is the status date.
  const START = new Date(2026, 8, 7);
  const TODAY_WEEK = 12;

  // Milestones: [id, name, weeks of work, ids it depends on, done]
  const milestone = ([id, name, weeks, after, done]) => ({ id, name, weeks, after, done, slip: 0 });
  // Stories: [title, points, state]
  const story = ([title, points, state]) => ({ title, points, state });
  const checklist = (names, ready) => names.map((name, i) => ({ name, ok: i < ready }));

  function sampleProjects() {
    return [
      {
        name: 'Warehouse database migration',
        scope: 'Move order and inventory data to a managed PostgreSQL database on AWS.',
        budget: 180, spent: 104, toGo: 72, burn: 8,
        milestones: [
          ['req', 'Requirements signed off', 3, [], true],
          ['env', 'AWS environment ready', 4, ['req'], true],
          ['map', 'Data mapping approved', 3, ['req'], true],
          ['mig', 'Trial migration', 5, ['env', 'map'], false],
          ['uat', 'User acceptance testing', 3, ['mig'], false],
          ['cut', 'Cutover and handoff', 2, ['uat'], false],
        ].map(milestone),
        gate: 'Ready to test',
        artifacts: checklist(['Test plan reviewed', 'Rollback plan reviewed', 'Data validation results', 'Support owner named'], 2),
        changes: [
          { title: 'Add two years of order history', cost: 14, weeks: 2, on: 'mig', status: 'pending' },
          { title: 'Add a read replica for reporting', cost: 9, weeks: 1, on: 'uat', status: 'pending' },
        ],
        team: [['Project lead', 60], ['Database engineer', 110], ['Cloud engineer', 80], ['Analyst', 50]],
        velocity: [18, 22, 19, 24],
        stories: [
          ['Script the schema conversion', 5, 'done'],
          ['Row-count reconciliation report', 3, 'doing'],
          ['Mask customer data in test', 5, 'doing'],
          ['Cutover runbook, first draft', 3, 'todo'],
          ['Alerting on replication lag', 5, 'todo'],
        ].map(story),
        impediments: [{ title: 'Waiting on network access from customer IT', open: true }],
      },
      {
        name: 'Customer portal integration',
        scope: 'Connect the customer portal to billing and support so accounts stay in step.',
        budget: 95, spent: 41, toGo: 52, burn: 5,
        milestones: [
          ['req', 'Requirements signed off', 2, [], true],
          ['api', 'API contract agreed', 3, ['req'], true],
          ['bill', 'Billing connection', 5, ['api'], true],
          ['sup', 'Support connection', 4, ['api'], false],
          ['uat', 'User acceptance testing', 3, ['bill', 'sup'], false],
          ['live', 'Launch', 1, ['uat'], false],
        ].map(milestone),
        gate: 'Build complete',
        artifacts: checklist(['API contract reviewed', 'Security review', 'Error handling tested'], 1),
        changes: [{ title: 'Single sign-on for portal users', cost: 12, weeks: 3, on: 'sup', status: 'pending' }],
        team: [['Project lead', 40], ['Integration engineer', 100], ['QA analyst', 70]],
        velocity: [14, 13, 16, 15],
        stories: [
          ['Sync account status from billing', 5, 'done'],
          ['Retry failed webhooks', 3, 'done'],
          ['Open a ticket from the portal', 8, 'doing'],
          ['Audit log for account changes', 3, 'todo'],
        ].map(story),
        impediments: [],
      },
      {
        name: 'Operations reporting rollout',
        scope: 'Replace weekly spreadsheets with Power BI dashboards the operations team trusts.',
        budget: 60, spent: 38, toGo: 21, burn: 4,
        milestones: [
          ['kpi', 'Measures agreed', 3, [], true],
          ['data', 'Data model built', 4, ['kpi'], true],
          ['dash', 'Dashboards built', 4, ['data'], true],
          ['check', 'Figures reconciled', 3, ['dash'], false],
          ['train', 'Training and handoff', 2, ['check'], false],
        ].map(milestone),
        gate: 'Ready to launch',
        artifacts: checklist(['Figures match the source system', 'Access list approved', 'User guide reviewed'], 2),
        changes: [],
        team: [['Project lead', 30], ['Data analyst', 90]],
        velocity: [10, 12, 11, 13],
        stories: [
          ['Reconcile monthly totals', 5, 'doing'],
          ['Row-level access by region', 5, 'todo'],
          ['One-page user guide', 2, 'todo'],
        ].map(story),
        impediments: [],
      },
    ];
  }

  // 2. RULES ------------------------------------------------------------------

  // A milestone starts when the ones it depends on finish. Milestones are listed
  // in dependency order, so one pass is enough.
  function schedule(project, withSlip = true) {
    const finish = {};
    return project.milestones.map((m) => {
      const start = Math.max(0, ...m.after.map((id) => finish[id]));
      finish[m.id] = start + m.weeks + (withSlip ? m.slip : 0);
      return { ...m, start, end: finish[m.id] };
    });
  }

  const lastWeek = (rows) => Math.max(...rows.map((row) => row.end));

  // Weeks the end date has moved from the original plan.
  const delay = (project) => lastWeek(schedule(project)) - lastWeek(schedule(project, false));

  // Approved changes raise the budget and the forecast. Every week of delay costs
  // one more week of burn, which nobody has budgeted for.
  function money(project) {
    const added = project.changes.filter((c) => c.status === 'approved').reduce((sum, c) => sum + c.cost, 0);
    const budget = project.budget + added;
    const forecast = project.spent + project.toGo + added + delay(project) * project.burn;
    return { budget, spent: project.spent, forecast, variance: budget - forecast };
  }

  function health(project) {
    const late = delay(project);
    const { budget, variance } = money(project);
    const blockers = project.impediments.filter((i) => i.open).length;
    const over = -variance;
    if (late >= 3 || over > budget * 0.05) return 'Off track';
    if (late >= 1 || over > 0 || blockers) return 'At risk';
    return 'On track';
  }

  const points = (project, state) => project.stories.filter((s) => s.state === state).reduce((sum, s) => sum + s.points, 0);

  const gateBlockers = (project) => {
    const list = [];
    const unready = project.artifacts.filter((a) => !a.ok).length;
    const pending = project.changes.filter((c) => c.status === 'pending').length;
    if (unready) list.push(`${unready} ${unready === 1 ? 'item' : 'items'} not reviewed`);
    if (pending) list.push(`${pending} change ${pending === 1 ? 'request' : 'requests'} awaiting a decision`);
    return list;
  };

  const dateOf = (week) => new Date(START.getFullYear(), START.getMonth(), START.getDate() + week * 7)
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const dollars = (thousands) => `$${thousands.toLocaleString('en-US')}k`;
  const weeks = (n) => `${n} ${n === 1 ? 'week' : 'weeks'}`;

  function statusReport(project) {
    const rows = schedule(project);
    const next = rows.find((row) => !row.done);
    const late = delay(project);
    const { budget, forecast, variance } = money(project);
    const open = project.impediments.filter((i) => i.open).map((i) => i.title);
    const pending = project.changes.filter((c) => c.status === 'pending').map((c) => c.title);
    const blocked = gateBlockers(project);
    return [
      `${project.name}: ${health(project)}`,
      `Status as of ${dateOf(TODAY_WEEK)}`,
      '',
      `Schedule: finishes ${dateOf(lastWeek(rows))}, ${late ? `${weeks(late)} later than planned` : 'on the planned date'}.`,
      next ? `Next milestone: ${next.name}, due ${dateOf(next.end)}.` : 'All milestones are complete.',
      `Budget: forecast ${dollars(forecast)} against ${dollars(budget)}, ${variance < 0 ? `${dollars(-variance)} over` : `${dollars(variance)} under`}.`,
      `Gate "${project.gate}": ${project.passed ? 'passed' : blocked.length ? blocked.join('; ') : 'ready to pass'}.`,
      `Sprint: ${points(project, 'done')} of ${project.stories.reduce((s, x) => s + x.points, 0)} points done.`,
      `Blockers: ${open.length ? open.join('; ') : 'none'}.`,
      `Decisions needed: ${pending.length ? pending.join('; ') : 'none'}.`,
    ].join('\n');
  }

  function portfolioCsv(projects) {
    const header = ['Project', 'Health', 'Finish date', 'Weeks late', 'Budget ($k)', 'Spent ($k)', 'Forecast ($k)', 'Variance ($k)', 'Open blockers'];
    const lines = projects.map((p) => {
      const m = money(p);
      return [p.name, health(p), dateOf(lastWeek(schedule(p))), delay(p), m.budget, m.spent, m.forecast, m.variance, p.impediments.filter((i) => i.open).length];
    });
    return [header, ...lines].map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  }

  // 3. SCREEN -----------------------------------------------------------------

  const VIEWS = ['Schedule', 'Governance', 'Financials', 'Sprint', 'Status report'];
  const NEXT_STATE = { todo: 'doing', doing: 'done', done: 'todo' };
  const STATE_NAMES = { todo: 'To do', doing: 'In progress', done: 'Done' };

  let projects = sampleProjects();
  let current = 0;
  let view = VIEWS[0];
  let message = '';

  // Lower-case a leading capital for mid-sentence use, but leave acronyms such as AWS and API alone.
  const lowerFirst = (text) => text.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pill = (label) => {
    const tone = { 'On track': 'good', 'At risk': 'warn', 'Off track': 'bad' }[label] || 'plain';
    return `<span class="iq-pill is-${tone}">${label}</span>`;
  };
  // Every button carries data-act (what it does), data-i (which one) and a key used to restore focus.
  const button = (act, i, label, { cls = '', disabled = false, name = '', pressed } = {}) =>
    `<button type="button" class="iq-button ${cls}" data-act="${act}" data-i="${i}" data-key="${act}-${i}"${disabled ? ' disabled' : ''}${name ? ` aria-label="${escape(name)}"` : ''}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${label}</button>`;

  const screens = {
    Schedule(p) {
      const rows = schedule(p);
      const base = schedule(p, false);
      const span = Math.max(lastWeek(rows), TODAY_WEEK) + 1;
      const pct = (week) => `${(week / span) * 100}%`;
      const items = rows.map((row, i) => `
        <li class="iq-row">
          <div class="iq-row-name">
            <strong>${row.name}</strong>
            <span>${row.done ? 'Done' : `Due ${dateOf(row.end)}`}${row.after.length ? `, after ${row.after.map((id) => lowerFirst(rows.find((r) => r.id === id).name)).join(' and ')}` : ''}</span>
          </div>
          <div class="iq-track" aria-hidden="true">
            <i class="iq-base" style="left:${pct(base[i].start)};width:${pct(base[i].end - base[i].start)}"></i>
            <i class="iq-bar ${row.done ? 'is-done' : row.end > base[i].end ? 'is-late' : ''}" style="left:${pct(row.start)};width:${pct(row.end - row.start)}"></i>
            <i class="iq-today" style="left:${pct(TODAY_WEEK)}"></i>
          </div>
          <div class="iq-row-actions">${row.done ? '' : `
            ${button('pull', i, '−', { disabled: !row.slip, name: `Recover one week on ${row.name}` })}
            ${button('slip', i, '+1 week', { name: `Slip ${row.name} by one week` })}`}
          </div>
        </li>`).join('');
      return `<p class="iq-hint">Slip a milestone and watch everything that depends on it move. The thin bar is the original plan, the upright mark is today.</p>
        <ul class="iq-gantt">${items}</ul>`;
    },

    Governance(p) {
      const blocked = gateBlockers(p);
      const artifacts = p.artifacts.map((a, i) => `
        <li><label><input type="checkbox" data-act="artifact" data-i="${i}" data-key="artifact-${i}"${a.ok ? ' checked' : ''}${p.passed ? ' disabled' : ''}> ${a.name}</label></li>`).join('');
      const changes = p.changes.map((c, i) => `
        <li class="iq-change">
          <div><strong>${c.title}</strong><span>Adds ${dollars(c.cost)} and ${weeks(c.weeks)} to ${lowerFirst(p.milestones.find((m) => m.id === c.on).name)}</span></div>
          ${c.status === 'pending'
            ? `<div class="iq-actions">${button('approve', i, 'Approve', { name: `Approve: ${c.title}` })}${button('reject', i, 'Reject', { name: `Reject: ${c.title}` })}</div>`
            : pill(c.status === 'approved' ? 'Approved' : 'Rejected')}
        </li>`).join('');
      return `<div class="iq-columns">
          <section><h4>Gate review: ${p.gate}</h4>
            <ul class="iq-checks">${artifacts}</ul>
            <p class="iq-hint">${p.passed ? 'Gate passed.' : blocked.length ? `Blocked: ${blocked.join(' and ')}.` : 'Everything is reviewed and decided.'}</p>
            ${button('gate', 0, p.passed ? 'Passed' : 'Pass the gate', { cls: 'is-primary', disabled: p.passed || blocked.length > 0 })}
          </section>
          <section><h4>Change requests</h4>
            <ul>${changes || '<li class="iq-hint">No change requests.</li>'}</ul>
          </section>
        </div>`;
    },

    Financials(p) {
      const m = money(p);
      const top = Math.max(m.budget, m.forecast);
      const bar = (label, value, cls) => `<li><span>${label}</span><div class="iq-meter"><i class="${cls}" style="width:${(value / top) * 100}%"></i></div><strong>${dollars(value)}</strong></li>`;
      const team = p.team.map(([role, load]) => `<li><span>${role}</span><div class="iq-meter"><i class="${load > 100 ? 'is-late' : ''}" style="width:${Math.min(load, 100)}%"></i></div><strong>${load}%${load > 100 ? ' over' : ''}</strong></li>`).join('');
      return `<div class="iq-columns">
          <section><h4>Budget and forecast</h4>
            <ul class="iq-bars">${bar('Budget', m.budget, '')}${bar('Spent to date', m.spent, 'is-done')}${bar('Forecast at finish', m.forecast, m.variance < 0 ? 'is-late' : '')}</ul>
            <p class="iq-figure ${m.variance < 0 ? 'is-bad' : ''}">${dollars(Math.abs(m.variance))} ${m.variance < 0 ? 'over budget' : 'under budget'}</p>
            <p class="iq-hint">Forecast is spend to date, plus remaining work, plus approved changes, plus ${dollars(p.burn)} for each week of delay.</p>
          </section>
          <section><h4>Resource allocation</h4><ul class="iq-bars">${team}</ul></section>
        </div>`;
    },

    Sprint(p) {
      const columns = Object.keys(STATE_NAMES).map((state) => `
        <section><h4>${STATE_NAMES[state]}, ${points(p, state)} points</h4><ul class="iq-cards">
          ${p.stories.map((s, i) => (s.state !== state ? '' : `<li><button type="button" class="iq-card" data-act="story" data-i="${i}" data-key="story-${i}" aria-label="${escape(s.title)}, ${s.points} points. Move to ${STATE_NAMES[NEXT_STATE[state]]}"><span>${s.title}</span><strong>${s.points}</strong></button></li>`)).join('')}
        </ul></section>`).join('');
      const history = [...p.velocity, points(p, 'done')];
      const peak = Math.max(...history, 1);
      const chart = history.map((value, i) => `<li><strong>${value}</strong><i class="${i === history.length - 1 ? 'is-now' : ''}" style="height:${(value / peak) * 64}px"></i><span>${i === history.length - 1 ? 'Now' : `S${i + 1}`}</span></li>`).join('');
      const impediments = p.impediments.map((x, i) => `<li class="iq-change"><div><strong>${x.title}</strong></div>${x.open ? button('resolve', i, 'Resolve', { name: `Resolve: ${x.title}` }) : pill('Resolved')}</li>`).join('');
      return `<p class="iq-hint">Select a story to move it to the next column.</p>
        <div class="iq-board">${columns}</div>
        <div class="iq-columns">
          <section><h4>Velocity, points per sprint</h4><ol class="iq-velocity">${chart}</ol></section>
          <section><h4>Impediments</h4><ul>${impediments || '<li class="iq-hint">Nothing is blocking the team.</li>'}</ul></section>
        </div>`;
    },

    'Status report'(p) {
      return `<p class="iq-hint">Written from the current state, so it changes with every decision you make.</p>
        <pre class="iq-report">${escape(statusReport(p))}</pre>
        <div class="iq-actions">${button('copy', 0, 'Copy report', { cls: 'is-primary' })}${button('csv', 0, 'Download portfolio CSV')}</div>`;
    },
  };

  function render() {
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const p = projects[current];
    const late = delay(p);
    const { variance } = money(p);
    root.innerHTML = `
      <div class="iq-side">
        <p class="iq-brand">DeliveryIQ</p>
        <ul class="iq-projects" aria-label="Projects">${projects.map((x, i) => `
          <li><button type="button" data-act="project" data-i="${i}" data-key="project-${i}" aria-pressed="${i === current}"><span>${x.name}</span>${pill(health(x))}</button></li>`).join('')}
        </ul>
        ${button('reset', 0, 'Start over', { cls: 'is-text' })}
      </div>
      <div class="iq-main">
        <div class="iq-head">
          <div><h3>${p.name}</h3><p>${p.scope}</p></div>
          ${pill(health(p))}
        </div>
        <dl class="iq-summary">
          <div><dt>Finish</dt><dd>${dateOf(lastWeek(schedule(p)))}</dd></div>
          <div><dt>Schedule</dt><dd class="${late ? 'is-bad' : ''}">${late ? `${weeks(late)} late` : 'On plan'}</dd></div>
          <div><dt>Budget</dt><dd class="${variance < 0 ? 'is-bad' : ''}">${dollars(Math.abs(variance))} ${variance < 0 ? 'over' : 'under'}</dd></div>
          <div><dt>Open blockers</dt><dd>${p.impediments.filter((x) => x.open).length}</dd></div>
        </dl>
        <div class="iq-tabs" role="group" aria-label="View">${VIEWS.map((name, i) => button('view', i, name, { pressed: name === view })).join('')}</div>
        <div class="iq-view">${screens[view](p)}</div>
        <p class="iq-message" role="status">${message}</p>
      </div>`;
    if (focused) {
      const target = root.querySelector(`[data-key="${focused}"]`);
      // If the control just used is now gone or disabled, keep focus inside the app.
      if (target && !target.disabled) target.focus({ preventScroll: true });
      else root.querySelector('.iq-tabs [aria-pressed="true"]').focus({ preventScroll: true });
    }
  }

  const actions = {
    project: (p, i) => { current = i; },
    view: (p, i) => { view = VIEWS[i]; },
    slip: (p, i) => { p.milestones[i].slip += 1; },
    pull: (p, i) => { p.milestones[i].slip -= 1; },
    artifact: (p, i) => { p.artifacts[i].ok = !p.artifacts[i].ok; },
    gate: (p) => { p.passed = true; },
    approve: (p, i) => {
      const change = p.changes[i];
      change.status = 'approved';
      p.milestones.find((m) => m.id === change.on).slip += change.weeks;
      message = `Approved. The schedule and forecast now include “${change.title}”.`;
    },
    reject: (p, i) => { p.changes[i].status = 'rejected'; },
    story: (p, i) => { p.stories[i].state = NEXT_STATE[p.stories[i].state]; },
    resolve: (p, i) => { p.impediments[i].open = false; },
    reset: () => { projects = sampleProjects(); current = 0; view = VIEWS[0]; },
    copy: (p) => {
      const done = (text) => { message = text; render(); };
      if (!navigator.clipboard) { message = 'Select the report text to copy it.'; return; }
      navigator.clipboard.writeText(statusReport(p)).then(() => done('Report copied.'), () => done('Select the report text to copy it.'));
    },
    csv: () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([portfolioCsv(projects)], { type: 'text/csv' }));
      link.download = 'deliveryiq-portfolio.csv';
      link.click();
      URL.revokeObjectURL(link.href);
      message = 'CSV downloaded. It opens in Excel and loads into Power BI.';
    },
  };

  root.addEventListener('click', (event) => {
    const control = event.target.closest('[data-act]');
    if (!control) return;
    message = '';
    actions[control.dataset.act](projects[current], Number(control.dataset.i));
    render();
  });

  render();
})();
