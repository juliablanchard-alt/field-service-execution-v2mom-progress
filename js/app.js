// Field Service Mobile Dashboard JavaScript

// Utility: Convert names to proper case (never ALL CAPS)
const toProperCase = (str) =>
  str ? str.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()) : '';

// Global state
let currentTab = 'kanban';
let v2momData = null;
let featuresData = null;
let kanbanData = null;
let teamsData = null;

// ═══════════════════════════════════════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  // Load initial tab data
  loadTeamsData();
  loadKanbanData();
  loadV2MOMData();
});

// ═══════════════════════════════════════════════════════════════════════════
// TEAMS DATA
// ═══════════════════════════════════════════════════════════════════════════

async function loadTeamsData() {
  try {
    const response = await fetch('data/teams.json');
    teamsData = await response.json();
  } catch (error) {
    console.error('Error loading teams data:', error);
    teamsData = { teams: [] };
  }
}

function getProductOwnerForTeam(teamName) {
  if (!teamsData || !teamName) return null;
  const team = teamsData.teams.find(t => t.name === teamName);
  return team?.product_owner || null;
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB SWITCHING
// ═══════════════════════════════════════════════════════════════════════════

function appSwitchTab(tabName) {
  // Hide all tabs
  document.querySelectorAll('.tab-content').forEach(tab => {
    tab.classList.remove('active');
  });

  // Remove active from all buttons
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('active');
  });

  // Show selected tab
  const tabElement = document.getElementById(`tab-${tabName}`);
  if (tabElement) {
    tabElement.classList.add('active');
  }

  // Mark button as active
  event.target.closest('.tab-btn')?.classList.add('active');

  currentTab = tabName;

  // Load tab-specific data
  if (tabName === 'list' && !featuresData) {
    loadFeatureList();
  } else if (tabName === 'v2mom' && !v2momData) {
    loadV2MOMData();
  } else if (tabName === 'execution') {
    if (typeof loadExecutionData === 'function') {
      loadExecutionData();
    } else {
      console.error('loadExecutionData not loaded yet');
    }
  }

  if (tabName === 'gusmap') {
    requestAnimationFrame(drawGusmapSnake);
  }
}

function drawGusmapSnake() {
  const svg = document.getElementById('gusmap-snake-svg');
  if (!svg) return;

  const body = svg.parentElement;
  const bodyRect = body.getBoundingClientRect();

  const bubbles = [
    document.querySelector('.gusmap-bubble-0'),
    document.querySelector('.gusmap-bubble-1'),
    document.querySelector('.gusmap-bubble-2'),
    document.querySelector('.gusmap-bubble-3'),
  ];
  if (bubbles.some(b => !b)) return;

  // Phase 1 card (right card in row 1) — snake wraps around its outside edges
  const card1 = document.querySelector('.gusmap-row-1 .gusmap-cards-row .gusmap-phase-card:last-child');
  if (!card1) return;
  const card1Rect = card1.getBoundingClientRect();

  // Bubble centres relative to gusmap-body
  const centres = bubbles.map(b => {
    const r = b.getBoundingClientRect();
    return {
      x: r.left - bodyRect.left + r.width / 2,
      y: r.top  - bodyRect.top  + r.height / 2,
    };
  });
  const [p0, p1, p2, p3] = centres;

  // Right edge of Phase 1 card + gap — the vertical drop runs here
  const gap = 8;
  const rightX = card1Rect.right - bodyRect.left + gap;

  // y1 = row-1 bubble centre, y2 = row-2 bubble centre
  const y1 = p0.y;
  const y2 = p2.y;

  // 3-turn rounded snake (no upward segment — the right vertical drop spans y1→y2 directly):
  //   Phase0 ──right──► [Phase1 on line] ──right──► corner1
  //   ──down──► corner2 ──left──► Phase2 ──right──► Phase3
  const cr = 14;
  const d = [
    `M ${p0.x} ${y1}`,
    // ── right past Phase 1 to corner 1 (top-right) ──
    `L ${rightX - cr} ${y1}`,
    `Q ${rightX} ${y1}  ${rightX} ${y1 + cr}`,
    // ── down to corner 2 (bottom-right, at y2) ──
    `L ${rightX} ${y2 - cr}`,
    `Q ${rightX} ${y2}  ${rightX - cr} ${y2}`,
    // ── left to Phase 2 bubble centre, then right to Phase 3 ──
    `L ${p2.x} ${y2}`,
    `L ${p3.x} ${y2}`,
  ].join(' ');

  svg.innerHTML = `<path d="${d}" fill="none" stroke="#d1d5db" stroke-width="2" stroke-linecap="round"/>`;


  svg.style.height = (bodyRect.height + 40) + 'px';
}

// ═══════════════════════════════════════════════════════════════════════════
// KANBAN TAB
// ═══════════════════════════════════════════════════════════════════════════

async function loadKanbanData() {
  try {
    const cacheBuster = Date.now();
    const [dataResponse, kpisResponse] = await Promise.all([
      fetch('data/kanban_data.json'),
      fetch('data/kanban_kpis.json')
    ]);

    window.kanbanData = await dataResponse.json();
    kanbanData = window.kanbanData;
    const kpis = await kpisResponse.json();

    document.getElementById('kanban-loading').style.display = 'none';
    const boardContainer = document.getElementById('boardContainer');
    boardContainer.style.display = 'block';
    boardContainer.style.overflowX = 'auto';
    boardContainer.style.overflowY = 'visible';
    document.getElementById('kanban-kpi-strip').style.display = 'block';
    document.getElementById('kanban-filter-bar').style.display = 'block';

    renderKanbanFilters();
    renderKanbanBoard();
  } catch (error) {
    console.error('Error loading kanban data:', error);
    showToast('Failed to load kanban data', 'error');
  }
}

function renderKanbanKPIs(filteredItems, swimRows) {
  const strip = document.getElementById('kanban-kpi-strip');
  const container = document.getElementById('kanban-kpi-cards');
  if (!strip || !container) return;

  // Count items per column
  function countInCol(colId) {
    return filteredItems.filter(i => i.phase_id === colId).length;
  }

  // Count all epics across filtered features
  const totalEpics = filteredItems.reduce((sum, i) => sum + (i.epics || []).length, 0);

  // Count unique programs that have filtered items
  const totalPrograms = (swimRows || []).filter(r =>
    filteredItems.some(i => i.program_id === r.id)
  ).length;

  // Count total filtered projects
  const totalProjects = filteredItems.length;

  const cards = [
    { num: totalEpics,                         label: 'TOTAL EPICS',    color: '#5c6bc0' },
    { num: totalPrograms,                      label: 'PROGRAMS',       color: '#5c6bc0' },
    { num: totalProjects,                      label: 'PROJECTS',       color: '#5c6bc0' },
    { num: countInCol('SEED-264-COL-0'),       label: 'PM BACKLOG',     color: '#4472C4' },
    { num: countInCol('SEED-264-COL-1'),       label: 'READY FOR POD',  color: '#4472C4' },
    { num: countInCol('SEED-264-COL-2'),       label: 'PROTOTYPE',      color: '#00B0C8' },
    { num: countInCol('SEED-264-COL-3'),       label: 'READY FOR LT',   color: '#00B0C8' },
    { num: countInCol('SEED-264-COL-4'),       label: 'APPROVED',       color: '#00B0C8' },
    { num: countInCol('SEED-264-COL-5'),       label: 'EXECUTION',      color: '#2E9E6B' },
    { num: countInCol('SEED-264-COL-7'),       label: 'ENABLEMENT',     color: '#1e3a5f' },
  ].map(c => `
    <div class="pdlc-kpi-card">
      <div class="pdlc-kpi-num" style="color:${c.color}">${c.num}</div>
      <div class="pdlc-kpi-label">${c.label}</div>
    </div>`).join('');

  container.innerHTML = cards;
  strip.style.display = '';
}

function renderKanbanFilters() {
  // Populate portfolio dropdown
  const portfolioSelect = document.getElementById('filter-portfolio');
  portfolioSelect.textContent = '';

  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = 'All Portfolios';
  portfolioSelect.appendChild(defaultOption);

  (kanbanData.portfolios || []).forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    portfolioSelect.appendChild(opt);
  });

  // Populate programs dropdown (all programs initially)
  populateProgramsDropdown('');


  // Populate phases dropdown
  const phaseSelect = document.getElementById('filter-phase');
  phaseSelect.textContent = '';
  const allPhases = document.createElement('option');
  allPhases.value = '';
  allPhases.textContent = 'All Phases';
  phaseSelect.appendChild(allPhases);

  const phaseOptions = ['Backlog', 'Phase 0', 'Alignment & Inspection', 'Phase 1', 'Readiness Inspection', 'Launch Inspection', 'Phase 3', 'Deferred'];
  phaseOptions.forEach(phase => {
    const opt = document.createElement('option');
    opt.value = phase;
    opt.textContent = phase;
    phaseSelect.appendChild(opt);
  });

  // Populate health dropdown with colored dots
  const healthSelect = document.getElementById('filter-health');
  healthSelect.textContent = '';
  const allHealth = document.createElement('option');
  allHealth.value = '';
  allHealth.textContent = 'All Health';
  healthSelect.appendChild(allHealth);

  const healthOptions = [
    { value: 'On Track', label: '🟢 On Track' },
    { value: 'At Risk', label: '🟡 At Risk' },
    { value: 'Off Track', label: '🔴 Off Track' }
  ];
  healthOptions.forEach(health => {
    const opt = document.createElement('option');
    opt.value = health.value;
    opt.textContent = health.label;
    healthSelect.appendChild(opt);
  });

  // Populate status dropdown
  const statusSelect = document.getElementById('filter-status');
  statusSelect.textContent = '';
  const allStatus = document.createElement('option');
  allStatus.value = '';
  allStatus.textContent = 'All Status';
  statusSelect.appendChild(allStatus);

  const statusOptions = ['In Progress', 'Not Started', 'At Risk', 'Shipped', 'On Hold', 'Descoped'];
  statusOptions.forEach(status => {
    const opt = document.createElement('option');
    opt.value = status;
    opt.textContent = status;
    statusSelect.appendChild(opt);
  });

  // Populate teams dropdown (11 teams, abbreviated)
  const teamSelect = document.getElementById('filter-team');
  teamSelect.textContent = '';
  const allTeams = document.createElement('option');
  allTeams.value = '';
  allTeams.textContent = 'All Teams';
  teamSelect.appendChild(allTeams);

  const teamOptions = [
    'SFS Frontline AI',
    'SFS Mobile Assets',
    'SFS MLaD',
    'SFS Mobile Core',
    'SFS Mobile Exp',
    'SFS Admin',
    'SFS Loc Intel',
    'SFS Workforce',
    'SFS Customer',
    'SFS Info',
    'SFS Safety'
  ];
  teamOptions.forEach(team => {
    const opt = document.createElement('option');
    opt.value = team;
    opt.textContent = team;
    teamSelect.appendChild(opt);
  });

  // Populate PMs dropdown
  const pmSelect = document.getElementById('filter-pm');
  pmSelect.textContent = '';
  const allPMs = document.createElement('option');
  allPMs.value = '';
  allPMs.textContent = 'All PMs';
  pmSelect.appendChild(allPMs);

  const pmOptions = ['Will Carpenter', 'Sharon Adler', 'Nitasha Walia', 'Kara Carerri'];
  pmOptions.forEach(pm => {
    const opt = document.createElement('option');
    opt.value = pm;
    opt.textContent = pm;
    pmSelect.appendChild(opt);
  });

  // When portfolio changes: repopulate programs, reset program selection, re-render
  portfolioSelect.addEventListener('change', () => {
    const portId = portfolioSelect.value;
    populateProgramsDropdown(portId);
    document.getElementById('filter-program').value = '';
    renderKanbanBoard();
  });

  // When program changes: re-render board
  document.getElementById('filter-program').addEventListener('change', () => {
    renderKanbanBoard();
  });
}

function populateProgramsDropdown(portfolioId) {
  const programSelect = document.getElementById('filter-program');
  programSelect.textContent = '';

  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = portfolioId ? 'All Programs' : 'All Programs';
  programSelect.appendChild(allOpt);

  let programs = kanbanData.programs || [];
  if (portfolioId) {
    programs = programs.filter(p => p.portfolio_id === portfolioId);
  }

  programs.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    programSelect.appendChild(opt);
  });
}

function clearKanbanFilters() {
  document.getElementById('filter-portfolio').value = '';
  populateProgramsDropdown('');
  document.getElementById('filter-program').value = '';
  document.getElementById('filter-phase').value = '';
  document.getElementById('filter-health').value = '';
  document.getElementById('filter-status').value = '';
  document.getElementById('filter-team').value = '';
  document.getElementById('filter-pm').value = '';
  renderKanbanBoard();
}

function renderKanbanBoard() {
  const container = document.getElementById('boardContainer');
  container.textContent = '';

  const phases = kanbanData.phases || [];
  let programs = kanbanData.programs || [];
  let features = kanbanData.features || [];

  // Filter by selected portfolio
  const selectedPortfolio = document.getElementById('filter-portfolio')?.value;
  if (selectedPortfolio) {
    programs = programs.filter(p => p.portfolio_id === selectedPortfolio);
  }

  // Filter by selected program
  const selectedProgram = document.getElementById('filter-program')?.value;
  if (selectedProgram) {
    programs = programs.filter(p => p.id === selectedProgram);
  }

  // Create program lookup for enriching features with portfolio context
  const programLookup = {};
  programs.forEach(p => {
    programLookup[p.id] = p;
  });

  // Filter features to only those in the filtered programs and enrich with program/portfolio data
  const programIds = new Set(programs.map(p => p.id));
  features = features.filter(f => programIds.has(f.program_id)).map(f => ({
    ...f,
    portfolio_id: programLookup[f.program_id]?.portfolio_id,
    program: programLookup[f.program_id]
  }));

  // Filter features by phase
  const selectedPhase = document.getElementById('filter-phase')?.value;
  if (selectedPhase) {
    features = features.filter(f => f.phase === selectedPhase);
  }

  // Filter features by health
  const selectedHealth = document.getElementById('filter-health')?.value;
  if (selectedHealth) {
    features = features.filter(f => f.health === selectedHealth);
  }

  // Filter features by status
  const selectedStatus = document.getElementById('filter-status')?.value;
  if (selectedStatus) {
    features = features.filter(f => f.status === selectedStatus);
  }

  // Filter features by team
  const selectedTeam = document.getElementById('filter-team')?.value;
  if (selectedTeam) {
    features = features.filter(f => f.team === selectedTeam);
  }

  // Filter features by PM
  const selectedPM = document.getElementById('filter-pm')?.value;
  if (selectedPM) {
    features = features.filter(f => f.pm === selectedPM);
  }

  // Column metadata with phase grouping
  const COL_META = {
    'SEED-264-COL-0': { icon: '💡', label: 'PM BACKLOG', sub: 'Ideation & Prioritization', color: '#4472C4', phase: 0, phaseLabel: 'IDEATION & PRIORITIZATION' },
    'SEED-264-COL-1': { icon: '🔬', label: 'PROTOTYPE', sub: 'Discovery & Prototyping', color: '#00B0C8', phase: 1, phaseLabel: 'DISCOVERY & PROTOTYPING' },
    'SEED-264-COL-2': { icon: '👀', label: 'READY FOR LT REVIEW', sub: 'Discovery & Prototyping', color: '#00B0C8', phase: 1, phaseLabel: 'DISCOVERY & PROTOTYPING' },
    'SEED-264-COL-3': { icon: '📦', label: 'TECH READINESS / PLANNING', sub: 'Productization & GTM Initiation', color: '#2E9E6B', phase: 2, phaseLabel: 'PRODUCTIZATION & GTM INITIATION' },
    'SEED-264-COL-4': { icon: '⚡', label: 'EXECUTION', sub: 'Productization & GTM Initiation', color: '#2E9E6B', phase: 2, phaseLabel: 'PRODUCTIZATION & GTM INITIATION' },
    'SEED-264-COL-5': { icon: '🚀', label: 'ENABLEMENT', sub: 'GTM Readiness & Adoption', color: '#1e3a5f', phase: 3, phaseLabel: 'GTM READINESS & ADOPTION' },
    'SEED-264-COL-6': { icon: '🎯', label: 'LAUNCH INSPECTION', sub: 'Launch Gate Review', color: '#1e3a5f', phase: 3, phaseLabel: 'GTM READINESS & ADOPTION' },
    'SEED-264-COL-7': { icon: '⏸️', label: 'DEFERRED', sub: 'Pushed / Parking Lot', color: '#94a3b8', phase: 99, phaseLabel: 'DEFERRED' }
  };

  // Build phase groups from consecutive columns sharing the same phase number
  const phaseGroups = [];
  let lastPhase = null;
  phases.forEach(phase => {
    const m = COL_META[phase.id] || { phase: 99, phaseLabel: phase.name, color: '#64748b' };
    if (m.phase !== lastPhase) {
      phaseGroups.push({ phase: m.phase, label: m.phaseLabel, color: m.color, count: 1 });
      lastPhase = m.phase;
    } else {
      phaseGroups[phaseGroups.length - 1].count++;
    }
  });

  // Create swimlane grid with 285px program column, 280px phase columns, and TWO header rows
  const grid = document.createElement('div');
  grid.className = 'sl-wrap';
  const colTemplate = '285px ' + phases.map(() => '280px').join(' ');
  grid.innerHTML = `<div class="sl-grid" style="grid-template-columns: ${colTemplate}; grid-template-rows: 36px auto auto; display: grid; gap: 1px; background: #e5e7eb; border: 1px solid #e5e7eb; border-radius: 8px;"></div>`;

  const gridDiv = grid.querySelector('.sl-grid');

  // Row 1: Phase group headers
  const phaseCorner = document.createElement('div');
  phaseCorner.className = 'sl-phase-corner';
  gridDiv.appendChild(phaseCorner);

  phaseGroups.forEach(group => {
    const phaseClass = group.phase >= 99 ? 'sl-phase-deferred' : `sl-phase-${group.phase}`;
    const phaseHeader = document.createElement('div');
    phaseHeader.className = `sl-phase-header ${phaseClass}`;
    phaseHeader.style.gridColumn = `span ${group.count}`;

    const phaseNumHtml = group.phase < 99 ? `<span class="sl-phase-num">${group.phase}</span>` : '';
    phaseHeader.innerHTML = `
      ${phaseNumHtml}
      <span class="sl-phase-label">${group.label}</span>
    `;
    gridDiv.appendChild(phaseHeader);
  });

  // Row 2: Sub-column headers
  const corner = document.createElement('div');
  corner.className = 'sl-corner';
  corner.innerHTML = '<span class="sl-corner-label">PROGRAMS</span>';
  gridDiv.appendChild(corner);

  phases.forEach(phase => {
    const m = COL_META[phase.id] || { icon: '▪', label: phase.name, sub: '', color: '#64748b', phase: 4 };
    const cnt = features.filter(f => f.phase_id === phase.id).length;
    const colHeader = document.createElement('div');
    colHeader.className = `sl-col-header sl-col-phase-${m.phase}`;
    colHeader.innerHTML = `
      <div class="sl-col-icon">${m.icon}</div>
      <div class="sl-col-label">${m.label || phase.name}</div>
      <div class="sl-col-subtitle">${m.sub || ''}</div>
      <div class="sl-col-count">${cnt}</div>
    `;
    gridDiv.appendChild(colHeader);
  });

  // Program rows
  programs.forEach(program => {
    const programRow = document.createElement('div');
    programRow.style.cssText = 'display: contents;';

    // Calculate feature count for this program
    const featureCount = features.filter(f => f.program_id === program.id).length;

    // Program name cell - two-line layout (280px x 160px), top-aligned
    const programCell = document.createElement('div');
    programCell.style.cssText = 'background: white; padding: 10.4px 12px; border-right: 2px solid #e5e7eb; display: flex; flex-direction: column; justify-content: flex-start; gap: 0.5rem; min-height: 160px;';

    // Line 1: Dot + Program Name + Count badge (count flows with text)
    const line1 = document.createElement('div');
    line1.style.cssText = 'display: flex; align-items: flex-start; gap: 0.5rem;';

    const programDot = document.createElement('span');
    programDot.textContent = '●';
    programDot.style.cssText = 'color: #3b82f6; font-size: 0.75rem; flex-shrink: 0; margin-top: 0.125rem;';

    // Wrapper that allows natural text wrapping, count badge stays with last word
    const textWrapper = document.createElement('div');
    textWrapper.style.cssText = 'font-weight: 600; font-size: 0.875rem; color: #1f2937; line-height: 1.3;';

    // Split program name to get last word
    const words = program.name.split(' ');
    const lastWord = words.pop();
    const remainingText = words.join(' ');

    if (remainingText) {
      const programName = document.createElement('span');
      programName.textContent = remainingText + ' ';
      textWrapper.appendChild(programName);
    }

    // Wrap last word and count together so they don't break apart
    const lastWordWrapper = document.createElement('span');
    lastWordWrapper.style.cssText = 'white-space: nowrap;';
    lastWordWrapper.textContent = lastWord + ' ';

    const programCount = document.createElement('span');
    programCount.style.cssText = 'background: #f3f4f6; color: #6b7280; font-size: 0.7rem; padding: 0.15rem 0.4rem; border-radius: 4px; font-weight: 600; min-width: 18px; height: 13px; display: inline-flex; align-items: center; justify-content: center; margin-left: 6px; vertical-align: middle;';
    programCount.textContent = featureCount;

    lastWordWrapper.appendChild(programCount);
    textWrapper.appendChild(lastWordWrapper);

    line1.appendChild(programDot);
    line1.appendChild(textWrapper);

    programCell.appendChild(line1);

    // Line 2: V2MOM badge (if exists)
    if (program.v2mom) {
      const line2 = document.createElement('div');
      line2.style.cssText = 'display: flex; align-items: center; padding-left: 1.25rem;';

      const v2momBadge = document.createElement('span');
      v2momBadge.style.cssText = 'background: #e0e7ff; color: #4338ca; font-size: 0.7rem; padding: 0.2rem 0.4rem; border-radius: 4px; font-weight: 600; display: inline-flex; align-items: center; gap: 0.25rem;';
      v2momBadge.innerHTML = '📋 V2MOM';

      line2.appendChild(v2momBadge);
      programCell.appendChild(line2);
    }

    gridDiv.appendChild(programCell);

    // Phase cells for this program
    phases.forEach(phase => {
      const phaseCell = document.createElement('div');
      phaseCell.className = 'sl-cell';
      phaseCell.dataset.colId = phase.id;
      phaseCell.dataset.rowId = program.id;
      phaseCell.style.cssText = 'background: #fafbfc; padding: 1rem; min-height: 160px;';

      // Find features for this program/phase
      const programFeatures = features.filter(f => f.program_id === program.id && f.phase_id === phase.id);

      programFeatures.forEach(feature => {
        const card = createFeatureCard(feature);
        phaseCell.appendChild(card);
      });

      gridDiv.appendChild(phaseCell);
    });
  });

  container.appendChild(grid);

  // Wire up drag and drop
  wireKanbanDragDrop(container, phases, features);

  // Update KPIs to reflect filtered data
  renderKanbanKPIs(features, programs);
}

function createFeatureCard(feature) {
  const card = document.createElement('div');
  card.className = 'kb-card';
  card.draggable = true;
  card.dataset.featureId = feature.id;
  card.style.cssText = 'background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 0.875rem; margin-bottom: 0.75rem; cursor: pointer; transition: all 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.05);';
  card.onclick = () => openFeatureModal(feature);
  card.onmouseover = () => {
    card.style.boxShadow = '0 4px 12px rgba(59,95,192,0.15)';
    card.style.borderColor = '#3b5fc0';
    card.style.transform = 'translateY(-1px)';
  };
  card.onmouseout = () => {
    card.style.boxShadow = '0 1px 2px rgba(0,0,0,0.05)';
    card.style.borderColor = '#e5e7eb';
    card.style.transform = 'translateY(0)';
  };

  // Header: Title with count badge
  const header = document.createElement('div');
  header.style.cssText = 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.5rem;';

  // Tier dot + title
  const titleRow = document.createElement('div');
  titleRow.style.cssText = 'display: flex; align-items: flex-start; flex: 1;';

  const tierDot = document.createElement('span');
  tierDot.style.cssText = 'display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 0.5rem; margin-top: 0.25rem; flex-shrink: 0;';
  if (feature.tier === 1) tierDot.style.background = '#ef4444';
  else if (feature.tier === 2) tierDot.style.background = '#f97316';
  else tierDot.style.background = '#22c55e';

  const title = document.createElement('span');
  title.style.cssText = 'font-size: 0.8125rem; font-weight: 600; color: #1f2937; line-height: 1.3;';
  title.textContent = feature.name;

  titleRow.appendChild(tierDot);
  titleRow.appendChild(title);

  // Count badge (if has epics)
  if (feature.epics && feature.epics.length > 0) {
    const countBadge = document.createElement('span');
    countBadge.style.cssText = 'background: #3b5fc0; color: white; font-size: 0.75rem; font-weight: 700; padding: 0.125rem 0.5rem; border-radius: 12px; margin-left: 0.5rem; flex-shrink: 0;';
    countBadge.textContent = feature.epics.length + (feature.more_epics || 0);
    header.appendChild(titleRow);
    header.appendChild(countBadge);
  } else {
    header.appendChild(titleRow);
  }

  card.appendChild(header);

  // Badges row
  const badgesRow = document.createElement('div');
  badgesRow.style.cssText = 'display: flex; gap: 0.375rem; margin-bottom: 0.5rem; flex-wrap: wrap;';

  // Release badge (just icon and number, no background)
  if (feature.release) {
    const releaseBadge = document.createElement('span');
    releaseBadge.style.cssText = 'display: inline-flex; align-items: center; gap: 0.25rem; color: #6b7280; font-size: 0.75rem; font-weight: 600;';
    releaseBadge.textContent = '🎯 ' + feature.release;
    badgesRow.appendChild(releaseBadge);
  }

  // Status badge
  if (feature.status) {
    const statusBadge = document.createElement('span');
    statusBadge.style.cssText = 'background: #f3f4f6; color: #6b7280; font-size: 0.7rem; padding: 0.125rem 0.5rem; border-radius: 12px; font-weight: 600;';
    statusBadge.textContent = feature.status;
    badgesRow.appendChild(statusBadge);
  }

  card.appendChild(badgesRow);

  // V2MOM badge (if exists)
  if (feature.v2mom) {
    const v2momBadge = document.createElement('div');
    v2momBadge.style.cssText = 'background: #e0e7ff; color: #4338ca; font-size: 0.7rem; padding: 0.2rem 0.4rem; border-radius: 4px; font-weight: 600; display: inline-flex; align-items: center; gap: 0.25rem; margin-bottom: 0.5rem;';
    v2momBadge.textContent = '📋 ' + feature.v2mom;
    card.appendChild(v2momBadge);
  }

  // Version
  if (feature.version) {
    const version = document.createElement('div');
    version.style.cssText = 'font-size: 0.7rem; color: #9ca3af; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 0.25rem;';
    version.textContent = '📄 ' + feature.version;
    card.appendChild(version);
  }

  // Product Manager (renamed from Product Owner)
  if (feature.pm) {
    const pmRow = document.createElement('div');
    pmRow.style.cssText = 'font-size: 0.7rem; color: #6b7280; display: flex; align-items: center; gap: 0.25rem; margin-bottom: 0.5rem;';
    pmRow.textContent = '👤 ' + feature.pm;
    card.appendChild(pmRow);
  }

  // Progress bar (always show if progress field exists, even if 0)
  if (feature.progress !== undefined) {
    const progressContainer = document.createElement('div');
    progressContainer.style.cssText = 'margin-bottom: 0.5rem;';

    const progressBg = document.createElement('div');
    progressBg.style.cssText = 'width: 100%; height: 6px; background: #e5e7eb; border-radius: 3px; overflow: hidden;';

    const progressBar = document.createElement('div');
    progressBar.style.cssText = `width: ${feature.progress}%; height: 100%; background: #3b5fc0; border-radius: 3px; transition: width 0.3s;`;

    const progressText = document.createElement('div');
    progressText.style.cssText = 'font-size: 0.75rem; color: #6b7280; text-align: right; margin-top: 0.25rem;';
    progressText.textContent = `${feature.progress}%`;

    progressBg.appendChild(progressBar);
    progressContainer.appendChild(progressBg);
    progressContainer.appendChild(progressText);
    card.appendChild(progressContainer);
  }

  // Epic list (show first 3-4)
  if (feature.epics && feature.epics.length > 0) {
    console.log(`Rendering ${feature.epics.length} epics for feature: ${feature.name}`);
    const epicList = document.createElement('div');
    epicList.style.cssText = 'border-top: 1px solid #e5e7eb; padding-top: 0.5rem; margin-top: 0.5rem; display: flex; flex-direction: column; gap: 0.5rem;';

    // Show only first 3 epics
    const displayEpics = feature.epics.slice(0, 3);
    displayEpics.forEach(epic => {
      // Gray rounded box around each epic
      const epicBox = document.createElement('div');
      epicBox.style.cssText = 'background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 6px; padding: 0.5rem 0.625rem;';

      // Epic header row with dot and name
      const epicHeader = document.createElement('div');
      epicHeader.style.cssText = 'display: flex; align-items: center; gap: 0.375rem; margin-bottom: 0.375rem;';

      const dot = document.createElement('span');
      dot.style.cssText = 'width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: #d1d5db;';

      const epicName = document.createElement('span');
      epicName.style.cssText = 'flex: 1; font-size: 0.75rem; color: #1f2937; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
      epicName.textContent = epic.name;

      epicHeader.appendChild(dot);
      epicHeader.appendChild(epicName);
      epicBox.appendChild(epicHeader);

      // Badges row - team (green) and status (blue)
      const badgesRow = document.createElement('div');
      badgesRow.style.cssText = 'display: flex; gap: 0.375rem; flex-wrap: wrap;';

      if (epic.team) {
        const teamBadge = document.createElement('span');
        teamBadge.style.cssText = 'background: #d1fae5; color: #065f46; font-size: 0.65rem; padding: 0.2rem 0.4rem; border-radius: 4px; font-weight: 600; white-space: nowrap;';
        teamBadge.textContent = epic.team;
        badgesRow.appendChild(teamBadge);
      }

      if (epic.status) {
        const statusBadge = document.createElement('span');
        const statusColors = getStatusColors(epic.status);
        statusBadge.style.cssText = `background: ${statusColors.bg}; color: ${statusColors.color}; font-size: 0.65rem; padding: 0.2rem 0.4rem; border-radius: 4px; font-weight: 600; white-space: nowrap;`;
        statusBadge.textContent = epic.status;
        badgesRow.appendChild(statusBadge);
      }

      epicBox.appendChild(badgesRow);
      epicList.appendChild(epicBox);
    });

    // "+X more epics" link - show remaining count
    const totalEpics = feature.epics.length + (feature.more_epics || 0);
    if (totalEpics > 3) {
      const moreLink = document.createElement('div');
      moreLink.style.cssText = 'font-size: 0.75rem; color: #3b5fc0; text-align: center; padding-top: 0.25rem; font-weight: 600; cursor: pointer;';
      moreLink.textContent = `+${totalEpics - 3} more epics`;
      moreLink.onclick = (e) => {
        e.stopPropagation();
        openFeatureModal(feature);
      };
      epicList.appendChild(moreLink);
    }

    card.appendChild(epicList);
  }

  return card;
}

// ═══════════════════════════════════════════════════════════════════════════
// FEATURE LIST TAB
// ═══════════════════════════════════════════════════════════════════════════

let buildVehiclesData = null;
let expandedSections = {
  currentMonth: true,
  nextMonth: true,
  allFeatures: false  // collapsed by default (too many rows)
};

function toggleSection(sectionKey) {
  expandedSections[sectionKey] = !expandedSections[sectionKey];
  // Re-render the table
  if (kanbanData) {
    const features = kanbanData.features || [];
    const programs = kanbanData.programs || [];
    const epics = [];
    features.forEach(feature => {
      if (feature.epics && feature.epics.length > 0) {
        feature.epics.forEach(epic => {
          epics.push({
            ...epic,
            program_id: feature.program_id,
            project_name: feature.name,
            pm: feature.pm,
            team: feature.team,
            health: epic.status,
            scheduled_build: epic.scheduled_build,
            v2mom: feature.v2mom,
            description: feature.description
          });
        });
      }
    });
    renderFeatureList(epics, programs);
  }
}

async function loadFeatureList() {
  try {
    document.getElementById('list-loading').style.display = 'flex';

    // Load build vehicles data
    if (!buildVehiclesData) {
      const vehiclesResponse = await fetch('data/build_vehicles.json');
      buildVehiclesData = await vehiclesResponse.json();
    }

    // Load kanban data if not already loaded
    if (!kanbanData) {
      const cacheBuster = Date.now();
      const response = await fetch('data/kanban_data.json');
      kanbanData = await response.json();
    }

    const features = kanbanData?.features || [];
    const programs = kanbanData?.programs || [];

    // Flatten features into epics for display (since scheduled_build is at epic level)
    const epics = [];
    features.forEach(feature => {
      if (feature.epics && feature.epics.length > 0) {
        feature.epics.forEach(epic => {
          epics.push({
            ...epic,
            program_id: feature.program_id,
            project_name: feature.name,  // Store parent project name
            pm: feature.pm,
            team: feature.team,
            health: epic.status,  // Epic uses 'status', not 'health'
            scheduled_build: epic.scheduled_build,
            v2mom: feature.v2mom,
            description: feature.description
          });
        });
      }
    });

    document.getElementById('list-loading').style.display = 'none';
    document.getElementById('listContainer').style.display = 'block';

    console.log(`📊 Loaded ${epics.length} epics from ${features.length} features`);

    // Populate filters
    const programSelect = document.getElementById('fl-program');
    if (programSelect) {
      programSelect.textContent = '';
      const allProg = document.createElement('option');
      allProg.value = '';
      allProg.textContent = 'All Programs';
      programSelect.appendChild(allProg);
      programs.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        programSelect.appendChild(opt);
      });
    }

    const pmSelect = document.getElementById('fl-pm');
    if (pmSelect) {
      pmSelect.textContent = '';
      const allPMs = document.createElement('option');
      allPMs.value = '';
      allPMs.textContent = 'All PMs';
      pmSelect.appendChild(allPMs);
      const pmSet = new Set(features.map(f => f.pm).filter(Boolean));
      [...pmSet].sort().forEach(pm => {
        const opt = document.createElement('option');
        opt.value = pm;
        opt.textContent = pm;
        pmSelect.appendChild(opt);
      });
    }

    const healthSelect = document.getElementById('fl-health');
    if (healthSelect) {
      healthSelect.textContent = '';
      const allHealth = document.createElement('option');
      allHealth.value = '';
      allHealth.textContent = 'All Health';
      healthSelect.appendChild(allHealth);
      [
        { value: 'On Track',    label: '🟢 On Track' },
        { value: 'Watch',       label: '🟡 Watch' },
        { value: 'Blocked',     label: '🔴 Blocked' },
        { value: 'Not Started', label: '⚪ Not Started' },
      ].forEach(h => {
        const opt = document.createElement('option');
        opt.value = h.value;
        opt.textContent = h.label;
        healthSelect.appendChild(opt);
      });
    }

    renderFeatureList(epics, programs);
  } catch (error) {
    console.error('Error loading features:', error);
    console.error('Error details:', error.stack);
    document.getElementById('list-loading').style.display = 'none';
    document.getElementById('listContainer').innerHTML = '<div style="padding: 2rem; text-align: center; color: #ef4444;">Error loading features: ' + error.message + '</div>';
  }
}

const HEALTH_DISPLAY = {
  'On Track':    { label: 'On Track',    dot: '#16a34a' },
  'Watch':       { label: 'Watch',       dot: '#ca8a04' },
  'Blocked':     { label: 'Blocked',     dot: '#dc2626' },
  'Not Started': { label: 'Not Started', dot: '#9ca3af' },
};

function healthDot(health) {
  const h = HEALTH_DISPLAY[health];
  if (!h) return `<span style="color:#9ca3af">—</span>`;
  return `<span style="display:inline-flex;align-items:center;gap:5px">` +
    `<span style="width:8px;height:8px;border-radius:50%;background:${h.dot};flex-shrink:0"></span>` +
    `<span>${h.label}</span></span>`;
}

// ─── Build Vehicle Helpers ───────────────────────────────────────────────────

function getBuildVehicle(buildName) {
  if (!buildVehiclesData || !buildName) return null;
  return buildVehiclesData.vehicles.find(v => v.Name === buildName);
}

function getVehicleLabel(buildName, releaseDate) {
  if (!releaseDate) return buildName;
  const date = new Date(releaseDate);
  const month = date.toLocaleString('en-US', { month: 'short' });
  const day = date.getDate();
  return `${buildName} (${month} ${day})`;
}

function getVehicleColor(featureFreezeDate) {
  if (!featureFreezeDate) return '#9ca3af'; // Gray if no freeze date

  const now = new Date();
  const freeze = new Date(featureFreezeDate);
  const daysUntil = Math.floor((freeze - now) / (1000 * 60 * 60 * 24));

  if (daysUntil > 14) return '#16a34a';  // Green: >14 days
  if (daysUntil >= 7) return '#f59e0b';  // Yellow: 7-14 days
  return '#dc2626';                       // Red: <7 days
}

function getVehicleUrgencyClass(featureFreezeDate) {
  if (!featureFreezeDate) return 'safe'; // Default to safe if no freeze date

  const now = new Date();
  const freeze = new Date(featureFreezeDate);
  const daysUntil = Math.floor((freeze - now) / (1000 * 60 * 60 * 24));

  if (daysUntil > 14) return 'safe';    // >14 days
  if (daysUntil >= 7) return 'warning'; // 7-14 days
  return 'urgent';                       // <7 days
}

function isCurrentMonth(releaseDate) {
  if (!releaseDate) return false;
  const now = new Date();
  const release = new Date(releaseDate);
  return release.getMonth() === now.getMonth() && release.getFullYear() === now.getFullYear();
}

function isNextMonth(releaseDate) {
  if (!releaseDate) return false;
  const now = new Date();
  const release = new Date(releaseDate);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return release.getMonth() === nextMonth.getMonth() && release.getFullYear() === nextMonth.getFullYear();
}

// ─── Feature List Rendering ──────────────────────────────────────────────────

function renderFeatureList(epics, programs) {
  const tbody = document.getElementById('fl-tbody');
  tbody.textContent = '';

  // Sort by Release_Freeze__c (nulls last)
  const sortedEpics = [...epics].sort((a, b) => {
    const aVehicle = getBuildVehicle(a.scheduled_build);
    const bVehicle = getBuildVehicle(b.scheduled_build);
    const aDate = aVehicle?.Release_Freeze__c || 'Z';
    const bDate = bVehicle?.Release_Freeze__c || 'Z';
    return aDate.localeCompare(bDate);
  });

  // Count epics with patch builds
  const withPatchBuilds = sortedEpics.filter(epic => {
    const vehicle = getBuildVehicle(epic.scheduled_build);
    return vehicle && vehicle.Name && vehicle.Name.includes('.');
  }).length;

  // Update counter
  document.getElementById('fl-count').textContent =
    `${sortedEpics.length} epics (${withPatchBuilds} with patch builds)`;

  // Group into sections
  const currentMonth = [];
  const nextMonth = [];
  const allOther = [];

  sortedEpics.forEach(epic => {
    const vehicle = getBuildVehicle(epic.scheduled_build);
    if (vehicle && vehicle.Release_Freeze__c) {
      if (isCurrentMonth(vehicle.Release_Freeze__c)) {
        currentMonth.push(epic);
      } else if (isNextMonth(vehicle.Release_Freeze__c)) {
        nextMonth.push(epic);
      } else {
        allOther.push(epic);
      }
    } else {
      allOther.push(epic);
    }
  });

  // Debug: Log scheduled build names
  console.log('🔍 DEBUG - Build names found:', sortedEpics.map(e => e.scheduled_build).filter(Boolean));
  console.log('🔍 DEBUG - Available vehicles:', buildVehiclesData?.vehicles.map(v => v.Name));

  // Render sections with expand/collapse
  if (currentMonth.length > 0) {
    renderFeatureSection(tbody, 'CURRENT MONTH', 'currentMonth', currentMonth, programs);
  }
  if (nextMonth.length > 0) {
    renderFeatureSection(tbody, 'NEXT MONTH', 'nextMonth', nextMonth, programs);
  }
  if (allOther.length > 0) {
    renderFeatureSection(tbody, 'ALL FEATURES', 'allFeatures', allOther, programs);
  }
}

function renderFeatureSection(tbody, title, sectionKey, epics, programs) {
  const isExpanded = expandedSections[sectionKey];

  // Section header (collapsible)
  const headerRow = tbody.insertRow();
  headerRow.className = isExpanded ? 'fl-section-header' : 'fl-section-header collapsed';
  headerRow.onclick = () => toggleSection(sectionKey);

  const headerCell = headerRow.insertCell();
  headerCell.colSpan = 6;  // Changed from 7 to 6 (removed BUILD column)

  const toggleIcon = document.createElement('span');
  toggleIcon.className = 'fl-section-toggle-icon';
  toggleIcon.textContent = '▼';
  headerCell.appendChild(toggleIcon);

  const titleText = document.createTextNode(title);
  headerCell.appendChild(titleText);

  const countSpan = document.createElement('span');
  countSpan.className = 'fl-section-count';
  countSpan.textContent = `· ${epics.length} epics`;
  headerCell.appendChild(countSpan);

  // Early return if collapsed
  if (!isExpanded) {
    return;
  }

  // Epic rows
  epics.forEach(epic => {
    const program = programs.find(p => p.id === epic.program_id);
    const row = tbody.insertRow();
    row.dataset.programId = epic.program_id || '';
    row.dataset.pm        = (epic.pm || '').toLowerCase();
    row.dataset.health    = epic.health || '';
    row.style.cssText = 'border-bottom: 1px solid #e5e7eb; cursor: pointer; transition: background 0.2s;';
    row.onmouseover = () => row.style.background = '#f9fafb';
    row.onmouseout  = () => row.style.background = 'white';
    row.onclick     = () => {}; // TODO: epic modal

    // EPIC / PROJECT (epic name primary, project name secondary)
    const nameCell = row.insertCell();
    nameCell.style.cssText = 'padding: 10px 12px; font-size: 13px;';
    const epicDiv = document.createElement('div');
    epicDiv.style.cssText = 'font-weight: 600; color: #1f2937; font-size: 14px; margin-bottom: 2px;';
    epicDiv.textContent = epic.name || '—';
    nameCell.appendChild(epicDiv);
    if (epic.project_name) {
      const projectDiv = document.createElement('div');
      projectDiv.style.cssText = 'font-size: 11px; color: #9ca3af; font-weight: 400;';
      projectDiv.textContent = epic.project_name;
      nameCell.appendChild(projectDiv);
    }

    // HEALTH
    const healthCell = row.insertCell();
    healthCell.style.cssText = 'padding: 10px 12px; font-size: 13px; white-space: nowrap;';
    // healthDot returns safe HTML with only color literals from HEALTH_DISPLAY constant
    healthCell.innerHTML = healthDot(epic.health);

    // PM OWNER — stack multiple names vertically
    const pmCell = row.insertCell();
    pmCell.style.cssText = 'padding: 10px 12px;';
    if (epic.pm && epic.pm.includes(',')) {
      const owners = epic.pm.split(',').map(o => o.trim());
      const stackDiv = document.createElement('div');
      stackDiv.className = 'stacked-values';
      owners.forEach(owner => {
        const rowDiv = document.createElement('div');
        rowDiv.className = 'stacked-row';
        rowDiv.textContent = owner;
        stackDiv.appendChild(rowDiv);
      });
      pmCell.appendChild(stackDiv);
    } else {
      pmCell.style.cssText += 'color: #1f2937; font-size: 13px;';
      pmCell.textContent = epic.pm || '—';
    }

    // TEAM — stack multiple teams vertically
    const teamCell = row.insertCell();
    teamCell.style.cssText = 'padding: 10px 12px;';
    if (epic.team && epic.team.includes(',')) {
      const teams = epic.team.split(',').map(t => t.trim());
      const stackDiv = document.createElement('div');
      stackDiv.className = 'stacked-values';
      teams.forEach(team => {
        const rowDiv = document.createElement('div');
        rowDiv.className = 'stacked-row';
        rowDiv.textContent = team;
        stackDiv.appendChild(rowDiv);
      });
      teamCell.appendChild(stackDiv);
    } else {
      teamCell.style.cssText += 'color: #1f2937; font-size: 13px;';
      teamCell.textContent = epic.team || '—';
    }

    // MONTHLY VEHICLE (BUILD column removed - this is the only build info shown)
    const vehicleCell = row.insertCell();
    vehicleCell.style.cssText = 'padding: 10px 12px; font-size: 12px;';
    const vehicle = getBuildVehicle(epic.scheduled_build);
    const isPatchBuild = vehicle && vehicle.Name && vehicle.Name.includes('.');

    if (isPatchBuild && vehicle.Release_Freeze__c) {
      const label = getVehicleLabel(vehicle.Name, vehicle.Release_Freeze__c);
      const urgencyClass = getVehicleUrgencyClass(vehicle.Feature_Freeze__c);
      vehicleCell.innerHTML = `<span class="vehicle-badge ${urgencyClass}">${label}</span>`;
    } else {
      vehicleCell.className = 'vehicle-cell no-build';
      vehicleCell.style.cssText = 'padding: 10px 12px; font-size: 13px; color: #9ca3af; text-align: center;';
      vehicleCell.textContent = '—';
      vehicleCell.title = 'No patch build set in GUS';
    }

    // V2MOM ALIGNMENT
    const v2momCell = row.insertCell();
    v2momCell.style.cssText = 'padding: 10px 12px; font-size: 12px; overflow: hidden; text-overflow: ellipsis;';
    if (epic.v2mom) {
      const badge = document.createElement('span');
      badge.style.cssText = 'display:inline-block;background:#dbeafe;color:#1e40af;padding:3px 8px;border-radius:10px;font-size:11px;font-weight:600;';
      badge.textContent = epic.v2mom;
      v2momCell.appendChild(badge);
    } else {
      v2momCell.textContent = '—';
      v2momCell.style.color = '#9ca3af';
    }
  });
}

function filterList() {
  if (!kanbanData || !kanbanData.features) return;

  const search    = (document.getElementById('fl-search')?.value  || '').toLowerCase();
  const programId = document.getElementById('fl-program')?.value  || '';
  const pm        = (document.getElementById('fl-pm')?.value      || '').toLowerCase();
  const health    = document.getElementById('fl-health')?.value   || '';

  const tbody = document.getElementById('fl-tbody');
  if (!tbody) return;

  let visible = 0;
  let withPatchBuilds = 0;
  Array.from(tbody.rows).forEach(row => {
    // Skip section headers (colspan = 6 now that BUILD column is removed)
    if (row.cells.length === 1 && row.cells[0].colSpan === 6) {
      row.style.display = '';
      return;
    }

    const nameMatch    = !search    || row.cells[0]?.textContent.toLowerCase().includes(search);
    const programMatch = !programId || row.dataset.programId === programId;
    const pmMatch      = !pm        || row.dataset.pm === pm;
    const healthMatch  = !health    || row.dataset.health === health;

    const show = nameMatch && programMatch && pmMatch && healthMatch;
    row.style.display = show ? '' : 'none';
    if (show) {
      visible++;
      // Check if this row has a patch build (cell 4 has a colored badge, not "—")
      const vehicleCell = row.cells[4];  // Changed from 5 to 4 (BUILD column removed)
      if (vehicleCell && vehicleCell.textContent.trim() !== '—') {
        withPatchBuilds++;
      }
    }
  });

  document.getElementById('fl-count').textContent = `${visible} epics (${withPatchBuilds} with patch builds)`;
}

// ═══════════════════════════════════════════════════════════════════════════
// V2MOM TAB
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// V2MOM — STATE
// ═══════════════════════════════════════════════════════════════════════════

let v2momFilters = { status: [], owner: '', method: '', search: '' };
let v2momActionItems = [];  // session-local action items
let v2momHistory = [];      // session-local edit history
let v2momActiveSidePanel = null;
let v2momCollapsed = {};    // method collapse state

// ═══════════════════════════════════════════════════════════════════════════
// V2MOM — LOAD + RENDER
// ═══════════════════════════════════════════════════════════════════════════

async function loadV2MOMData() {
  try {
    const response = await fetch('data/v2mom_data.json');
    v2momData = await response.json();
    renderV2MOMScoreboard();
    renderV2MOMFilterBar();
    renderV2MOMMethods();
    document.getElementById('v2mom-filterbar').style.display = 'block';
  } catch (error) {
    console.error('Error loading V2MOM data:', error);
    document.getElementById('v2mom-scoreboard').innerHTML = '<p style="color:#ef4444;padding:1rem">Failed to load V2MOM data</p>';
  }
}

function getStatusLabel(status) {
  return { 'G':'On Track','Y':'Watch','R':'At Risk','P':'Paused','D':'Deferred','-':'Not Started','C':'Complete' }[status] || 'Not Started';
}

function getStatusColor(status) {
  return { 'G':'#22c55e','Y':'#f59e0b','R':'#ef4444','P':'#a855f7','D':'#6b7280','-':'#9ca3af','C':'#3b82f6' }[status] || '#9ca3af';
}

function getStatusBg(status) {
  return { 'G':'#dcfce7','Y':'#fef3c7','R':'#fee2e2','P':'#f3e8ff','D':'#f3f4f6','-':'#f9fafb','C':'#dbeafe' }[status] || '#f9fafb';
}

function getStatusTextColor(status) {
  return { 'G':'#166534','Y':'#92400e','R':'#991b1b','P':'#6b21a8','D':'#374151','-':'#6b7280','C':'#1e40af' }[status] || '#6b7280';
}

// Compute scoreboard from measures (handles D and - as "Not Started")
function computeScoreboard(measures) {
  const total = measures.length;
  const on_track = measures.filter(m => m.q1 === 'G').length;
  const watch    = measures.filter(m => m.q1 === 'Y').length;
  const at_risk  = measures.filter(m => m.q1 === 'R').length;
  const paused   = measures.filter(m => m.q1 === 'P').length;
  const not_started = measures.filter(m => ['D','-','C',''].includes(m.q1 || '')).length;
  return { total, on_track, watch, at_risk, paused, not_started };
}

function renderV2MOMScoreboard() {
  const scoreboard = document.getElementById('v2mom-scoreboard');
  const measures = v2momData.measures || [];
  const sb = computeScoreboard(measures);
  const pct = n => sb.total ? Math.round(n / sb.total * 100) : 0;

  const cards = [
    { key:'total',   label:'TOTAL MEASURES', value: sb.total,       color:'#3b5fc0', border:'#3b5fc0' },
    { key:'G',       label:'ON TRACK',        value: sb.on_track,    color:'#166534', border:'#22c55e', pct: pct(sb.on_track) },
    { key:'Y',       label:'WATCH',           value: sb.watch,       color:'#92400e', border:'#f59e0b', pct: pct(sb.watch) },
    { key:'R',       label:'AT RISK',         value: sb.at_risk,     color:'#991b1b', border:'#ef4444', pct: pct(sb.at_risk) },
    { key:'P',       label:'PAUSED',          value: sb.paused,      color:'#6b21a8', border:'#a855f7', pct: pct(sb.paused) },
    { key:'-',       label:'NOT STARTED',     value: sb.not_started, color:'#374151', border:'#9ca3af', pct: pct(sb.not_started) },
  ];

  scoreboard.className = 'v2mom-sb-grid';
  scoreboard.innerHTML = cards.map(c => `
    <div class="v2mom-sb-card" style="border-top-color:${c.border}" data-filter-status="${c.key}">
      <div class="v2mom-sb-value" style="color:${c.color}">${c.value}</div>
      <div class="v2mom-sb-label">${c.label}</div>
      ${c.pct !== undefined ? `<div class="v2mom-sb-pct">${c.pct}%</div>` : ''}
    </div>`).join('');
}

function renderV2MOMFilterBar() {
  const bar = document.getElementById('v2mom-filterbar');
  const measures = v2momData.measures || [];
  const methods = v2momData.methods || [];

  // Collect unique owners
  const ownerSet = new Set();
  measures.forEach(m => { if (m.owner) m.owner.split(',').forEach(o => ownerSet.add(o.trim())); });
  const owners = Array.from(ownerSet).sort();

  const activeQ = v2momData.active_quarter || 'q1';
  const qLabel = activeQ.toUpperCase();

  bar.innerHTML = `
    <div class="v2mom-fb-row">
      <span class="v2mom-fb-label">STATUS</span>
      <div class="v2mom-fb-chips">
        ${[['G','On Track','#22c55e'],['Y','Watch','#f59e0b'],['R','At Risk','#ef4444'],['P','Paused','#a855f7'],['-','Not Started','#9ca3af']].map(([s,l,c]) => `
          <button class="v2mom-chip" data-status="${s}" style="--chip-color:${c}" onclick="toggleStatusFilter('${s}')"><span class="v2mom-chip-dot"></span>${l}</button>
        `).join('')}
      </div>
    </div>
    <div class="v2mom-fb-row v2mom-fb-row2">
      <div class="v2mom-fb-group">
        <label class="v2mom-fb-label">MEASURE OWNER</label>
        <select class="v2mom-fb-select" id="v2mom-owner-filter" onchange="applyV2MOMFilters()">
          <option value="">All Owners</option>
          ${owners.map(o => `<option value="${o}">${o}</option>`).join('')}
        </select>
      </div>
      <div class="v2mom-fb-group">
        <label class="v2mom-fb-label">METHOD</label>
        <select class="v2mom-fb-select v2mom-fb-select-wide" id="v2mom-method-filter" onchange="applyV2MOMFilters()">
          <option value="">All Methods</option>
          ${methods.map(m => `<option value="${m.id}">${m.id}: ${m.name}</option>`).join('')}
        </select>
      </div>
      <div class="v2mom-fb-group">
        <label class="v2mom-fb-label">SEARCH</label>
        <div class="v2mom-fb-search-wrap">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#9ca3af" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <input class="v2mom-fb-search" id="v2mom-search" placeholder="Search measures..." oninput="applyV2MOMFilters()">
        </div>
      </div>
      <div class="v2mom-fb-actions">
        <button class="v2mom-btn v2mom-btn-ghost" onclick="resetV2MOMFilters()">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          Reset
        </button>
        <button class="v2mom-btn v2mom-btn-ghost" onclick="openPreviewModal()">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          Preview
        </button>
        <button class="v2mom-btn v2mom-btn-green" onclick="openCloseQuarterModal()">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 14 2 2 4-4"/></svg>
          Close Quarter
        </button>
      </div>
    </div>`;
}

function toggleStatusFilter(status) {
  const idx = v2momFilters.status.indexOf(status);
  if (idx === -1) v2momFilters.status.push(status);
  else v2momFilters.status.splice(idx, 1);
  applyV2MOMFilters();
}

function applyV2MOMFilters() {
  v2momFilters.owner  = (document.getElementById('v2mom-owner-filter')  || {}).value || '';
  v2momFilters.method = (document.getElementById('v2mom-method-filter') || {}).value || '';
  v2momFilters.search = ((document.getElementById('v2mom-search')       || {}).value || '').toLowerCase();

  // Update chip active states
  document.querySelectorAll('.v2mom-chip').forEach(chip => {
    const s = chip.dataset.status;
    chip.classList.toggle('active', v2momFilters.status.includes(s));
  });

  renderV2MOMMethods();
}

function resetV2MOMFilters() {
  v2momFilters = { status: [], owner: '', method: '', search: '' };
  const ownerEl = document.getElementById('v2mom-owner-filter');
  const methodEl = document.getElementById('v2mom-method-filter');
  const searchEl = document.getElementById('v2mom-search');
  if (ownerEl) ownerEl.value = '';
  if (methodEl) methodEl.value = '';
  if (searchEl) searchEl.value = '';
  document.querySelectorAll('.v2mom-chip').forEach(c => c.classList.remove('active'));
  renderV2MOMMethods();
}

function filterMeasures(measures) {
  return measures.filter(m => {
    if (v2momFilters.status.length > 0) {
      const s = m.q1 || '-';
      const matchStatus = v2momFilters.status.some(f => {
        if (f === '-') return ['D','-','C',''].includes(s);
        return s === f;
      });
      if (!matchStatus) return false;
    }
    if (v2momFilters.owner) {
      if (!m.owner || !m.owner.toLowerCase().includes(v2momFilters.owner.toLowerCase())) return false;
    }
    if (v2momFilters.search) {
      const hay = (m.name + ' ' + m.id + ' ' + (m.owner||'')).toLowerCase();
      if (!hay.includes(v2momFilters.search)) return false;
    }
    return true;
  });
}

function renderV2MOMMethods() {
  const container = document.getElementById('v2mom-methods');
  const methods = (v2momData && v2momData.methods) || [];
  const allMeasures = (v2momData && v2momData.measures) || [];
  const activeQ = (v2momData && v2momData.active_quarter) || 'q1';

  container.innerHTML = '';

  methods.forEach((method, idx) => {
    if (method.id === 'M5') console.log('M5 raw data:', JSON.stringify(method));
    if (v2momFilters.method && v2momFilters.method !== method.id) return;

    const methodMeasures = allMeasures.filter(m => m.method_id === method.id);
    const filtered = filterMeasures(methodMeasures);
    if (v2momFilters.status.length > 0 && filtered.length === 0) return;

    const onTrack = methodMeasures.filter(m => m.q1 === 'G').length;
    const total = methodMeasures.length;
    const methodStatus = method.q1_status || '-';
    const isCollapsed = v2momCollapsed[method.id] || false;

    // Group measures by section
    const sections = {};
    filtered.forEach(m => {
      const sec = m.section || 'General';
      if (!sections[sec]) sections[sec] = [];
      sections[sec].push(m);
    });

    // Progress bar segments
    const statCounts = { G:0, Y:0, R:0, P:0, other:0 };
    methodMeasures.forEach(m => {
      if (m.q1 === 'G') statCounts.G++;
      else if (m.q1 === 'Y') statCounts.Y++;
      else if (m.q1 === 'R') statCounts.R++;
      else if (m.q1 === 'P') statCounts.P++;
      else statCounts.other++;
    });
    const progressBar = total > 0 ? `
      <div class="v2mom-progress-bar">
        ${statCounts.G  ? `<div style="width:${statCounts.G/total*100}%;background:#22c55e" title="On Track: ${statCounts.G}"></div>` : ''}
        ${statCounts.Y  ? `<div style="width:${statCounts.Y/total*100}%;background:#f59e0b" title="Watch: ${statCounts.Y}"></div>` : ''}
        ${statCounts.R  ? `<div style="width:${statCounts.R/total*100}%;background:#ef4444" title="At Risk: ${statCounts.R}"></div>` : ''}
        ${statCounts.P  ? `<div style="width:${statCounts.P/total*100}%;background:#a855f7" title="Paused: ${statCounts.P}"></div>` : ''}
        ${statCounts.other ? `<div style="width:${statCounts.other/total*100}%;background:#d1d5db" title="Other: ${statCounts.other}"></div>` : ''}
      </div>` : '';

    const obstaclesHtml = (method.obstacles || []).length > 0 ? `
      <div class="v2mom-obstacles-section">
        <div class="v2mom-obstacles-title">⚠ Obstacles</div>
        <ul class="v2mom-obstacle-list">
          ${method.obstacles.map(o => `<li class="v2mom-obstacle-pill">${escapeHtml(o)}</li>`).join('')}
        </ul>
      </div>` : '';

    const tableRows = Object.keys(sections).length === 0
      ? `<tr class="measures-empty-row"><td colspan="7" style="text-align:center; color: var(--text-muted); padding: 1.5rem;">No measures added yet.</td></tr>`
      : Object.entries(sections).map(([section, measures]) => `
      <tr class="measure-group-row">
        <td colspan="7" class="measure-group-cell">${section.toUpperCase()}</td>
      </tr>
      ${measures.map(m => {
        const s = m.q1 || '-';
        const q2s = m.q2 || '';
        const q3s = m.q3 || '';
        const statusPill = `<span class="v2mom-status-pill" style="background:${getStatusBg(s)};color:${getStatusTextColor(s)}"><span class="v2mom-status-dot" style="background:${getStatusColor(s)}"></span>${getStatusLabel(s)}</span>`;
        const q2Cell = q2s ? `<span class="v2mom-status-pill v2mom-pill-sm" style="background:${getStatusBg(q2s)};color:${getStatusTextColor(q2s)}"><span class="v2mom-status-dot" style="background:${getStatusColor(q2s)}"></span></span>` : '<span class="q-oval">—</span>';
        const q3Cell = q3s ? `<span class="v2mom-status-pill v2mom-pill-sm" style="background:${getStatusBg(q3s)};color:${getStatusTextColor(q3s)}"><span class="v2mom-status-dot" style="background:${getStatusColor(q3s)}"></span></span>` : '<span class="q-oval">—</span>';
        const commentCell = m.q1_comment ? `<span class="v2mom-td-comment-inline">${escapeHtml(m.q1_comment)}</span>` : '<span class="v2mom-td-empty">—</span>';
        const ownerCell = m.owner ? m.owner.split(',').map(o => escapeHtml(o.trim())).join('<br>') : '—';
        return `<tr class="measure-row" data-measure-id="${m.id}">
          <td class="measure-id">${m.id}</td>
          <td class="measure-name">${escapeHtml(m.name)}</td>
          <td class="measure-owner">${ownerCell}</td>
          <td class="measure-status measure-status-active">${statusPill}</td>
          <td class="measure-status">${q2Cell}</td>
          <td class="measure-status">${q3Cell}</td>
          <td class="measure-comment">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:0.5rem">
              ${commentCell}
              <button class="v2mom-measure-edit-btn" onclick="event.stopPropagation();openMeasureDrawer('${method.id}','${m.id}')" title="Edit measure">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
            </div>
          </td>
        </tr>`;
      }).join('')}`).join('');

    const methodHtml = `
      <div class="v2mom-method-card" id="method-${method.id}">
        <div class="v2mom-method-header" onclick="toggleMethodCollapse('${method.id}')">
          <div class="v2mom-method-header-left">
            <span class="v2mom-method-badge">M${method.id.replace('M','')}</span>
            <span class="v2mom-method-status-dot" style="background:${getStatusColor(methodStatus)}"></span>
            <div>
              <div class="v2mom-method-name">${escapeHtml(method.name)}</div>
              <div class="v2mom-method-owners">${escapeHtml(method.owners || '')}</div>
            </div>
          </div>
          <div class="v2mom-method-header-right">
            ${progressBar}
            <span class="v2mom-method-count">${total} measures · ${onTrack} on track</span>
            <button class="v2mom-update-btn" onclick="event.stopPropagation();openMethodDrawer('${method.id}')">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              Update
            </button>
            <span class="v2mom-collapse-arrow ${isCollapsed ? 'collapsed' : ''}">▼</span>
          </div>
        </div>
        <div class="v2mom-method-body ${isCollapsed ? 'collapsed' : ''}">
          ${method.description ? `<div class="v2mom-desc">${escapeHtml(method.description)}</div>` : ''}
          ${obstaclesHtml}
          <div class="v2mom-table-wrap">
            <table class="v2mom-table">
              <thead>
                <tr>
                  <th class="measure-id">#</th>
                  <th class="measure-name">Measure</th>
                  <th class="measure-owner">Owner(s)</th>
                  <th class="measure-status measure-status-active">${activeQ.toUpperCase()}</th>
                  <th class="measure-status">Q2</th>
                  <th class="measure-status">Q3</th>
                  <th class="measure-comment measure-comment-header col-comments-header">
                    Q1 Comments &amp; Actions
                    <button class="thead-new-action-btn" onclick="openSidePanel('actions')">+ New Action</button>
                  </th>
                </tr>
              </thead>
              <tbody>${tableRows}</tbody>
            </table>
          </div>
        </div>
      </div>`;

    container.insertAdjacentHTML('beforeend', methodHtml);
  });
}

function toggleMethodCollapse(methodId) {
  v2momCollapsed[methodId] = !v2momCollapsed[methodId];
  const card = document.getElementById(`method-${methodId}`);
  if (!card) return;
  card.querySelector('.v2mom-method-body').classList.toggle('collapsed', v2momCollapsed[methodId]);
  card.querySelector('.v2mom-collapse-arrow').classList.toggle('collapsed', v2momCollapsed[methodId]);
}

// ── Drawer context (set by openMeasureDrawer, read by saveDrawer) ────────────
let drawerCtx = null;

function openMethodDrawer(methodId) {
  openMeasureDrawer(methodId, null);
}

function openMeasureDrawer(methodId, measureId) {
  const method = (v2momData.methods || []).find(m => m.id === methodId);
  if (!method) return;
  const measure = measureId
    ? (v2momData.measures || []).find(m => m.id === measureId)
    : null;

  document.getElementById('drawer-title').textContent = method.id + ' · ' + method.name;
  document.getElementById('drawer-subtitle').textContent = method.owners || '';
  document.getElementById('drawer-measure-name').textContent = measure
    ? measure.id + ' · ' + measure.name
    : 'Method overall status';

  const activeQ = v2momData.active_quarter || 'q1';
  const qData = measure ? {
    activeQ,
    q1: measure.q1 || '-',  q1_comment: measure.q1_comment || '',
    q2: measure.q2 || '-',  q2_comment: measure.q2_comment || '',
    q3: measure.q3 || '-',  q3_comment: measure.q3_comment || '',
    q4: measure.q4 || '-',  q4_comment: measure.q4_comment || '',
  } : {
    activeQ,
    q1: method.q1_status || '-',  q1_comment: method.q1_comment || '',
    q2: method.q2_status || '-',  q2_comment: method.q2_comment || '',
    q3: method.q3_status || '-',  q3_comment: method.q3_comment || '',
    q4: method.q4_status || '-',  q4_comment: method.q4_comment || '',
  };

  drawerCtx = { type: measure ? 'measure' : 'method', methodId, measureId };
  _populateDrawerFields(qData);
  document.getElementById('v2mom-drawer-overlay').classList.add('open');
  document.getElementById('v2mom-drawer').classList.add('open');
}

function _populateDrawerFields(qData) {
  const activeQ = qData.activeQ || 'q1';
  const activeStatus = qData[activeQ] || '-';
  const activeComment = qData[activeQ + '_comment'] || '';
  const allQs = ['q1', 'q2', 'q3', 'q4'];
  const activeIdx = allQs.indexOf(activeQ);
  const statuses = [['G','On Track'],['Y','Watch'],['R','At Risk'],['P','Paused'],['-','Not Started']];

  // Labels
  document.getElementById('drawer-active-q-current-label').textContent = 'Current ' + activeQ.toUpperCase() + ' Status';
  document.getElementById('drawer-active-q-update-label').textContent = 'Update ' + activeQ.toUpperCase() + ' Status';
  document.getElementById('drawer-active-q-comment-label').textContent = activeQ.toUpperCase() + ' Progress Comment';

  // Current status dot + label
  const dotEl = document.getElementById('drawer-current-active-q');
  const statusLabelEl = document.getElementById('drawer-current-active-q-label');
  dotEl.style.cssText = `width:12px;height:12px;border-radius:50%;background:${getStatusColor(activeStatus)};display:inline-block;flex-shrink:0`;
  statusLabelEl.textContent = getStatusLabel(activeStatus);
  statusLabelEl.style.color = getStatusColor(activeStatus);

  // Status picker for active quarter
  const picker = document.getElementById('drawer-status-picker');
  picker.innerHTML = statuses.map(([code, label]) => {
    const sel = activeStatus === code;
    const cls = sel ? ` selected selected-${code === '-' ? 'dash' : code}` : '';
    return `<button class="status-pick-btn${cls}" data-status="${code}"
      onclick="selectDrawerStatus('${code}')">
      <span style="width:8px;height:8px;border-radius:50%;background:${getStatusColor(code)};display:inline-block;flex-shrink:0"></span>
      ${label}</button>`;
  }).join('');

  // Active quarter comment
  document.getElementById('drawer-active-comment').value = activeComment;

  // Future quarters — compact dropdowns in a single row
  const futureQs = allQs.slice(activeIdx + 1);
  const futureEl = document.getElementById('drawer-future-quarters');
  if (futureQs.length) {
    const opts = [
      ['', 'No Status'],
      ['G', 'On Track'], ['Y', 'Watch'], ['R', 'At Risk'],
      ['P', 'Paused'], ['-', 'Not Started']
    ];
    futureEl.innerHTML = `<div class="drawer-future-row">
      ${futureQs.map(q => {
        const qStatus = qData[q] !== undefined ? qData[q] : '';
        return `<div class="drawer-future-col">
          <label class="drawer-field-label">${q.toUpperCase()} STATUS</label>
          <select class="drawer-select drawer-future-select" data-quarter="${q}">
            ${opts.map(([val, lbl]) =>
              `<option value="${val}"${qStatus === val ? ' selected' : ''}>${lbl}</option>`
            ).join('')}
          </select>
        </div>`;
      }).join('')}
    </div>`;
  } else {
    futureEl.innerHTML = '';
  }

  // Prior quarters accordion
  const priorQs = allQs.slice(0, activeIdx);
  const priorEl = document.getElementById('drawer-prior-accordion');
  const priorContent = document.getElementById('drawer-prior-content');
  const priorToggleBtn = document.getElementById('drawer-prior-toggle-btn');
  if (priorQs.length) {
    priorEl.style.display = '';
    document.getElementById('drawer-prior-toggle-label').textContent = 'Prior Quarters (' + priorQs.length + ')';
    priorToggleBtn.setAttribute('aria-expanded', 'false');
    priorContent.style.display = 'none';
    priorContent.innerHTML = [...priorQs].reverse().map(q => `
      <div class="drawer-quarter-block">
        <div class="drawer-quarter-label">${q.toUpperCase()} · ${getStatusLabel(qData[q] || '-')}</div>
        <p style="margin:4px 0 0;font-size:13px;color:#6b7280">${escapeHtml(qData[q + '_comment'] || '—')}</p>
      </div>`).join('');
  } else {
    priorEl.style.display = 'none';
  }
}

function selectDrawerStatus(code, quarter) {
  const activeQ = v2momData.active_quarter || 'q1';
  const isActive = !quarter || quarter === activeQ;
  const picker = isActive
    ? document.getElementById('drawer-status-picker')
    : document.querySelector(`#drawer-future-quarters .status-pick-btn[data-quarter="${quarter}"]`)?.closest('.drawer-status-picker');
  if (!picker) return;
  picker.querySelectorAll('.status-pick-btn').forEach(b => {
    b.classList.remove('selected', 'selected-G', 'selected-Y', 'selected-R', 'selected-P', 'selected-dash');
    if (b.dataset.status === code) {
      b.classList.add('selected', 'selected-' + (code === '-' ? 'dash' : code));
    }
  });
  if (isActive) {
    document.getElementById('drawer-current-active-q').style.background = getStatusColor(code);
    document.getElementById('drawer-current-active-q-label').textContent = getStatusLabel(code);
    document.getElementById('drawer-current-active-q-label').style.color = getStatusColor(code);
  }
}

function saveDrawer() {
  if (!drawerCtx) return;
  const activeQ = v2momData.active_quarter || 'q1';
  const allQs = ['q1', 'q2', 'q3', 'q4'];
  const updates = {};

  const activePicked = document.querySelector('#drawer-status-picker .status-pick-btn.selected');
  if (activePicked) updates[activeQ] = activePicked.dataset.status;
  updates[activeQ + '_comment'] = document.getElementById('drawer-active-comment').value;

  document.querySelectorAll('.drawer-future-select').forEach(sel => {
    if (sel.dataset.quarter) updates[sel.dataset.quarter] = sel.value;
  });

  if (drawerCtx.type === 'measure') {
    const measure = (v2momData.measures || []).find(m => m.id === drawerCtx.measureId);
    if (measure) Object.assign(measure, updates);
  } else {
    const method = (v2momData.methods || []).find(m => m.id === drawerCtx.methodId);
    if (method) {
      if (updates.q1) method.q1_status = updates.q1;
      if (updates.q1_comment !== undefined) method.q1_comment = updates.q1_comment;
    }
  }

  closeDrawer();
  renderV2MOMMethods();
  renderV2MOMScoreboard();
  showToast('Saved', 'success');
}

function togglePriorQuarters() {
  const content = document.getElementById('drawer-prior-content');
  const btn = document.getElementById('drawer-prior-toggle-btn');
  const expanded = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', String(!expanded));
  content.style.display = expanded ? 'none' : 'block';
}

function escapeHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ═══════════════════════════════════════════════════════════════════════════
// SIDE PANEL
// ═══════════════════════════════════════════════════════════════════════════

function openSidePanel(tool) {
  const panel = document.getElementById('side-panel');
  const overlay = document.getElementById('side-panel-overlay');
  const titleEl = document.getElementById('side-panel-title');
  const body = document.getElementById('side-panel-body');

  // Toggle off if same panel
  if (v2momActiveSidePanel === tool && panel.classList.contains('open')) {
    closeSidePanel();
    return;
  }
  v2momActiveSidePanel = tool;

  // Highlight active sidebar button
  document.querySelectorAll('.v2mom-sb-tool-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`.v2mom-sb-tool-btn[data-tool="${tool}"]`)?.classList.add('active');

  const titles = { actions:'Action Items', accountability:'Owner Accountability', summary:'Executive Summary', obstacles:'Obstacles & Risks', history:'Update History' };
  titleEl.textContent = titles[tool] || tool;

  overlay.classList.add('open');
  panel.classList.add('open');

  renderSidePanelContent(tool, body);
}

function closeSidePanel() {
  document.getElementById('side-panel').classList.remove('open');
  document.getElementById('side-panel-overlay').classList.remove('open');
  document.querySelectorAll('.v2mom-sb-tool-btn').forEach(b => b.classList.remove('active'));
  v2momActiveSidePanel = null;
}

function renderSidePanelContent(tool, container) {
  const measures = (v2momData && v2momData.measures) || [];
  const methods  = (v2momData && v2momData.methods)  || [];

  // Clear subtitle by default (only obstacles panel will set it)
  const subtitleEl = document.getElementById('side-panel-subtitle');
  if (subtitleEl) subtitleEl.textContent = '';

  if (tool === 'actions') {
    const open = v2momActionItems.filter(a => a.status !== 'done').length;
    container.innerHTML = `
      <div class="actions-panel">
        <div class="actions-toolbar">
          <span class="actions-count">${v2momActionItems.length} action${v2momActionItems.length !== 1 ? 's' : ''} · ${open} open</span>
          <button class="btn-action-new" onclick="openActionForm(null, null)">+ New Action</button>
        </div>
        <div id="actions-list" class="action-list">
          ${v2momActionItems.length === 0 ? '<div class="sp-empty">No action items yet.</div>' :
            v2momActionItems.map((a,i) => `
              <div class="sp-action-card">
                <div class="sp-action-top">
                  <span class="sp-action-status-dot" style="background:${{'not_started':'#9ca3af','in_progress':'#3b82f6','done':'#22c55e','blocked':'#ef4444'}[a.status]||'#9ca3af'}"></span>
                  <span class="sp-action-title">${escapeHtml(a.title)}</span>
                  <button class="sp-action-del" onclick="deleteActionItem(${i})" title="Delete">✕</button>
                </div>
                ${a.description ? `<div class="sp-action-desc">${escapeHtml(a.description)}</div>` : ''}
                <div class="sp-action-meta">
                  ${a.owner ? `<span>👤 ${escapeHtml(a.owner)}</span>` : ''}
                  ${a.dueDate ? `<span>📅 ${a.dueDate}</span>` : ''}
                  ${a.measure ? `<span>📋 ${escapeHtml(a.measure)}</span>` : ''}
                </div>
              </div>`).join('')}
        </div>
        <div id="action-form-container"></div>
      </div>`;
  }

  else if (tool === 'accountability') {
    const activeQ = v2momData.active_quarter || 'q1';
    const ownerMap = {};
    measures.forEach(m => {
      if (!m.owner) return;
      m.owner.split(',').forEach(raw => {
        const o = raw.trim();
        if (!o) return;
        if (!ownerMap[o]) ownerMap[o] = { total:0, G:0, Y:0, R:0, P:0, blank:0, measures:[] };
        ownerMap[o].total++;
        const st = m[activeQ] || '';
        if (st === 'G')      ownerMap[o].G++;
        else if (st === 'Y') ownerMap[o].Y++;
        else if (st === 'R') ownerMap[o].R++;
        else if (st === 'P') ownerMap[o].P++;
        else                  ownerMap[o].blank++;
        ownerMap[o].measures.push(m);
      });
    });
    const owners = Object.entries(ownerMap).sort((a,b) => b[1].total - a[1].total);
    const needsAttn = owners.filter(([,s]) => s.Y > 0).length;
    const escalate  = owners.filter(([,s]) => s.R > 0).length;
    const updatesDue = owners.filter(([,s]) => s.blank > 0).length;
    container.innerHTML = `
      <div class="acct-scoreboard">
        <div class="acct-kpi">
          <div class="acct-kpi-num">${owners.length}</div>
          <div class="acct-kpi-label">Total Owners</div>
        </div>
        <div class="acct-kpi acct-kpi-orange">
          <div class="acct-kpi-num">${needsAttn}</div>
          <div class="acct-kpi-label">Needs Attention</div>
        </div>
        <div class="acct-kpi acct-kpi-red">
          <div class="acct-kpi-num">${escalate}</div>
          <div class="acct-kpi-label">Escalation Needed</div>
        </div>
        <div class="acct-kpi">
          <div class="acct-kpi-num">${updatesDue}</div>
          <div class="acct-kpi-label">Updates Due</div>
        </div>
      </div>
      <div class="acct-table-wrap">
        <table class="acct-table">
          <thead><tr>
            <th class="acct-th acct-th-owner">OWNER</th>
            <th class="acct-th acct-th-num">TOTAL</th>
            <th class="acct-th acct-th-num">ATTN</th>
            <th class="acct-th acct-th-num">ESCL</th>
            <th class="acct-th acct-th-num">DUE</th>
            <th class="acct-th acct-th-status">STATUS</th>
            <th class="acct-th acct-th-action"></th>
          </tr></thead>
          <tbody>
            ${owners.map(([o,s], idx) => `
              <tr class="acct-row" onclick="toggleAcctDetail(this, ${idx})">
                <td class="acct-td acct-td-owner">
                  <div class="acct-owner-cell">
                    <div class="acct-avatar">${o.trim().charAt(0).toUpperCase()}</div>
                    <span class="acct-owner-name">${escapeHtml(o)}</span>
                  </div>
                </td>
                <td class="acct-td acct-td-num">${s.total}</td>
                <td class="acct-td acct-td-num ${s.Y ? 'acct-num-orange' : ''}">${s.Y || '—'}</td>
                <td class="acct-td acct-td-num ${s.R ? 'acct-num-red' : ''}">${s.R || '—'}</td>
                <td class="acct-td acct-td-num">${s.blank || '—'}</td>
                <td class="acct-td acct-td-status"><div class="acct-bubbles">${_acctStatusBubbles(s)}</div></td>
                <td class="acct-td acct-td-action"><button class="acct-nudge-btn" onclick="event.stopPropagation(); openNudgeModal(${idx})" data-owner-idx="${idx}">
                  <svg width="13" height="13" viewBox="0 0 127 127" xmlns="http://www.w3.org/2000/svg"><path d="M27.2 80c0 7.3-5.9 13.2-13.2 13.2S.8 87.3.8 80s5.9-13.2 13.2-13.2H27.2V80zm6.6 0c0-7.3 5.9-13.2 13.2-13.2s13.2 5.9 13.2 13.2v33c0 7.3-5.9 13.2-13.2 13.2S33.8 120.3 33.8 113V80z" fill="#E01E5A"/><path d="M47 27.2C47 19.9 52.9 14 60.2 14s13.2 5.9 13.2 13.2V40.4H47V27.2zm0 6.6c7.3 0 13.2 5.9 13.2 13.2S54.3 60.2 47 60.2H13.8C6.5 60.2.6 54.3.6 47S6.5 33.8 13.8 33.8H47z" fill="#36C5F0"/><path d="M99.8 47c0-7.3 5.9-13.2 13.2-13.2s13.2 5.9 13.2 13.2-5.9 13.2-13.2 13.2H99.8V47zm-6.6 0c0 7.3-5.9 13.2-13.2 13.2S66.8 54.3 66.8 47V13.8C66.8 6.5 72.7.6 80 .6s13.2 5.9 13.2 13.2V47z" fill="#2EB67D"/><path d="M80 99.8c7.3 0 13.2 5.9 13.2 13.2s-5.9 13.2-13.2 13.2-13.2-5.9-13.2-13.2V99.8H80zm0-6.6c-7.3 0-13.2-5.9-13.2-13.2s5.9-13.2 13.2-13.2h33.2c7.3 0 13.2 5.9 13.2 13.2s-5.9 13.2-13.2 13.2H80z" fill="#ECB22E"/></svg>
                  Nudge
                </button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    // store owners list for modal and detail row access
    window._acctOwners = owners;
    window._acctData = owners.map(([o,s]) => s);
  }

  else if (tool === 'summary') {
    const activeQ = v2momData.active_quarter || 'q1';
    const sb = computeScoreboard(measures);
    const t = sb.total || 1;

    // Build methods table
    const methodStats = methods.map(m => {
      const methodMeasures = measures.filter(ms => ms.method_id === m.id);
      const stats = {
        G: methodMeasures.filter(ms => ms[activeQ] === 'G').length,
        Y: methodMeasures.filter(ms => ms[activeQ] === 'Y').length,
        R: methodMeasures.filter(ms => ms[activeQ] === 'R').length,
        P: methodMeasures.filter(ms => ms[activeQ] === 'P').length,
        dash: methodMeasures.filter(ms => !ms[activeQ] || ms[activeQ] === '-').length,
      };
      return { method: m, stats };
    });

    const wins    = measures.filter(m => m[activeQ] === 'G' && m[`${activeQ}_comment`]);
    const watch   = measures.filter(m => m[activeQ] === 'Y' && m[`${activeQ}_comment`]);
    const blocked = measures.filter(m => m[activeQ] === 'R' && m[`${activeQ}_comment`]);

    // Helper functions for summary tabs
    const groupByMethod = (items) => {
      const groups = {};
      items.forEach(item => {
        const methodId = item.id.split('.')[0];
        const key = 'M' + methodId;
        if (!groups[key]) groups[key] = [];
        groups[key].push(item);
      });
      return groups;
    };

    const buildTabStrip = (groups, sectionId) => {
      const methodKeys = Object.keys(groups).sort();
      return `<div class="sp-tab-strip" data-section="${sectionId}">
        <button class="sp-tab active" data-filter="all" onclick="filterSummaryTab(this)">All</button>
        ${methodKeys.map(k =>
          `<button class="sp-tab" data-filter="${k}" onclick="filterSummaryTab(this)">${k}</button>`
        ).join('')}
      </div>`;
    };

    const renderItemsWithMethod = (items) => {
      return items.map(m => {
        const methodId = 'M' + m.id.split('.')[0];
        return `<div class="sp-summary-item" data-method="${methodId}"><span class="sp-summary-id">${m.id}</span><span class="sp-summary-name">${escapeHtml(m.name.substring(0,60))}</span><div class="sp-summary-comment">${escapeHtml((m[`${activeQ}_comment`]||'').substring(0,120))}</div></div>`;
      }).join('');
    };

    container.innerHTML = `
      <div class="sp-progress-bar">
        <div style="width:${sb.on_track/t*100}%;background:#22c55e" title="Green"></div>
        <div style="width:${sb.watch/t*100}%;background:#f59e0b" title="Yellow"></div>
        <div style="width:${sb.at_risk/t*100}%;background:#ef4444" title="Red"></div>
        <div style="width:${sb.paused/t*100}%;background:#a855f7" title="Planned"></div>
        <div style="width:${sb.not_started/t*100}%;background:#d1d5db" title="No Status"></div>
      </div>
      <div class="sp-legend">
        <span><span class="sp-legend-dot" style="background:#22c55e"></span>${sb.on_track} Green</span>
        <span><span class="sp-legend-dot" style="background:#f59e0b"></span>${sb.watch} Yellow</span>
        <span><span class="sp-legend-dot" style="background:#ef4444"></span>${sb.at_risk} Red</span>
        <span><span class="sp-legend-dot" style="background:#a855f7"></span>${sb.paused} Planned</span>
        <span><span class="sp-legend-dot" style="background:#d1d5db"></span>${sb.not_started} No Status</span>
      </div>

      <div class="sp-methods-table-label">METHODS</div>
      <table class="summary-table">
        <thead><tr>
          <th>METHOD</th>
          <th class="sum-num">G</th>
          <th class="sum-num">Y</th>
          <th class="sum-num">R</th>
          <th class="sum-num">P</th>
          <th class="sum-num">—</th>
          <th class="sum-num">●</th>
        </tr></thead>
        <tbody>
          ${methodStats.map(({method, stats}) => `
            <tr>
              <td class="sum-method-id">${escapeHtml(method.id)}&nbsp;<span class="sum-method-badge">${escapeHtml(method.name || '')}</span></td>
              <td class="sum-num sum-G">${stats.G || '—'}</td>
              <td class="sum-num sum-Y">${stats.Y || '—'}</td>
              <td class="sum-num sum-R">${stats.R || '—'}</td>
              <td class="sum-num" style="color:#a855f7">${stats.P || '—'}</td>
              <td class="sum-num" style="color:#9ca3af">${stats.dash || '—'}</td>
              <td class="sum-num"><span class="sp-status-dot-sm" style="background:${getStatusColor(method[`${activeQ}_status`] || '-')}"></span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      ${wins.length ? `
        <button class="summary-collapsible-btn" onclick="toggleSummarySection(this)" aria-expanded="false">
          <span class="summary-collapsible-chevron">▶</span>
          <span class="summary-collapsible-title" style="color:#16a34a">🏆 Wins & Highlights (${wins.length})</span>
        </button>
        <div class="summary-collapsible-body">
          ${buildTabStrip(groupByMethod(wins), 'wins')}
          ${renderItemsWithMethod(wins)}
        </div>
      ` : ''}

      ${watch.length ? `
        <button class="summary-collapsible-btn" onclick="toggleSummarySection(this)" aria-expanded="false">
          <span class="summary-collapsible-chevron">▶</span>
          <span class="summary-collapsible-title" style="color:#f97316">⚠️ Needs Attention (${watch.length})</span>
        </button>
        <div class="summary-collapsible-body">
          ${buildTabStrip(groupByMethod(watch), 'watch')}
          ${renderItemsWithMethod(watch)}
        </div>
      ` : ''}

      ${blocked.length ? `
        <button class="summary-collapsible-btn" onclick="toggleSummarySection(this)" aria-expanded="false">
          <span class="summary-collapsible-chevron">▶</span>
          <span class="summary-collapsible-title" style="color:#dc2626">🔴 Blockers / At Risk (${blocked.length})</span>
        </button>
        <div class="summary-collapsible-body">
          ${buildTabStrip(groupByMethod(blocked), 'blocked')}
          ${renderItemsWithMethod(blocked)}
        </div>
      ` : ''}
    `;
  }

  else if (tool === 'obstacles') {
    document.getElementById('side-panel-subtitle').textContent = 'FY27 Field Service & Operations V2MOM';
    const methodsWithObs = methods.filter(m => (m.obstacles||[]).length > 0);
    container.innerHTML = methodsWithObs.length === 0
      ? `<div class="side-empty-state">
          <div class="side-empty-icon">✅</div>
          <p>No obstacles recorded for any method.</p>
          <p class="side-empty-hint">Add obstacle rows to the Google Sheet to populate this panel.</p>
        </div>`
      : methodsWithObs.map(m => `
          <div class="obstacle-method-block">
            <div class="obstacle-method-header">
              <span class="obstacle-method-badge">${escapeHtml(m.id)}</span>
              <span class="obstacle-method-name">${escapeHtml(m.name)}</span>
            </div>
            <div class="obstacle-cards">
              ${(m.obstacles||[]).map(o => `<div class="obstacle-item">${escapeHtml(o)}</div>`).join('')}
            </div>
          </div>`).join('');
  }

  else if (tool === 'history') {
    container.innerHTML = v2momHistory.length === 0
      ? '<div class="sp-empty">🕐 No updates recorded yet.<br><small>Edits you make this session will appear here.</small></div>'
      : v2momHistory.slice().reverse().map(h => `
          <div class="sp-history-item">
            <span class="sp-status-dot-sm" style="background:${getStatusColor(h.status)}"></span>
            <div class="sp-history-body">
              <div class="sp-history-top"><span class="sp-summary-id">${h.measureId}</span><span class="v2mom-method-badge" style="font-size:0.65rem">${h.methodId}</span><span class="sp-history-badge">Local</span></div>
              <div class="sp-history-name">${escapeHtml(h.measureName.substring(0,80))}</div>
              ${h.comment ? `<div class="sp-summary-comment">${escapeHtml(h.comment.substring(0,100))}</div>` : ''}
              <div class="sp-history-time">${h.timestamp}</div>
            </div>
          </div>`).join('');
  }
}

function toggleSummarySection(btn) {
  const body = btn.nextElementSibling;
  const isOpen = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', !isOpen);
  body.classList.toggle('open');
}

function filterSummaryTab(btn) {
  const strip = btn.closest('.sp-tab-strip');
  const body = strip.closest('.summary-collapsible-body');
  const filter = btn.dataset.filter;

  strip.querySelectorAll('.sp-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');

  body.querySelectorAll('.sp-summary-item').forEach(item => {
    if (filter === 'all' || item.dataset.method === filter) {
      item.style.display = '';
    } else {
      item.style.display = 'none';
    }
  });
}

function openActionForm(editId, scopedMeasureIds) {
  console.log('openActionForm called:', editId, scopedMeasureIds);
  const formContainer = document.getElementById('action-form-container');
  console.log('formContainer found:', !!formContainer);
  if (!formContainer) return;

  const editing = editId !== null && editId !== undefined;
  const action = editing ? v2momActionItems[editId] : null;

  formContainer.innerHTML = `
    <div class="action-form">
      <div class="form-row">
        <label class="form-label">Title</label>
        <input type="text" class="form-input" id="action-title" value="${editing ? escapeHtml(action.title) : ''}" placeholder="Action title">
      </div>
      <div class="form-row">
        <label class="form-label">Description</label>
        <textarea class="form-textarea" id="action-description" placeholder="Details...">${editing ? escapeHtml(action.description || '') : ''}</textarea>
      </div>
      <div class="form-row-2col">
        <div class="form-row">
          <label class="form-label">Owner</label>
          <input type="text" class="form-input" id="action-owner" value="${editing ? escapeHtml(action.owner || '') : ''}" placeholder="Name">
        </div>
        <div class="form-row">
          <label class="form-label">Due Date</label>
          <input type="date" class="form-input" id="action-due" value="${editing ? (action.dueDate || '') : ''}">
        </div>
      </div>
      <div class="form-row-2col">
        <div class="form-row">
          <label class="form-label">Status</label>
          <select class="form-select form-select-status" id="action-status">
            <option value="not_started" ${editing && action.status === 'not_started' ? 'selected' : ''}>Not Started</option>
            <option value="in_progress" ${editing && action.status === 'in_progress' ? 'selected' : ''}>In Progress</option>
            <option value="done" ${editing && action.status === 'done' ? 'selected' : ''}>Done</option>
            <option value="blocked" ${editing && action.status === 'blocked' ? 'selected' : ''}>Blocked</option>
          </select>
        </div>
        <div class="form-row">
          <label class="form-label">Linked Measure</label>
          <select class="form-select form-select-measure" id="action-measure">
            <option value="">None</option>
            ${(() => {
              const methods = (v2momData && v2momData.methods) || [];
              const measureOptions = methods.flatMap(m => (m.measures || []).filter(ms => {
                if (ms.isGroup) return false;
                if (scopedMeasureIds && scopedMeasureIds.length > 0) return scopedMeasureIds.includes(ms.id);
                return true;
              }).map(ms => ({ value: ms.id, label: ms.id + ' · ' + ms.name.slice(0, 60) })));
              return measureOptions.map(opt => `<option value="${opt.value}" ${editing && action.measure === opt.value ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`).join('');
            })()}
          </select>
        </div>
      </div>
      <div class="form-btns">
        <button class="btn-ghost-sm" onclick="closeActionForm()">Cancel</button>
        <button class="btn-primary-sm" onclick="saveActionItem(${editing ? editId : 'null'})">Save</button>
      </div>
    </div>`;
}

function closeActionForm() {
  const formContainer = document.getElementById('action-form-container');
  if (formContainer) formContainer.innerHTML = '';
}

function saveActionItem(editId) {
  const title = (document.getElementById('action-title')||{}).value?.trim();
  if (!title) { showToast('Title is required', 'error'); return; }

  const actionData = {
    title,
    description: (document.getElementById('action-description')||{}).value?.trim() || '',
    owner:    (document.getElementById('action-owner')||{}).value?.trim() || '',
    status:   (document.getElementById('action-status')||{}).value || 'not_started',
    dueDate:  (document.getElementById('action-due')||{}).value || '',
    measure:  (document.getElementById('action-measure')||{}).value || '',
  };

  if (editId !== null && editId !== undefined) {
    v2momActionItems[editId] = actionData;
  } else {
    v2momActionItems.push(actionData);
  }

  renderSidePanelContent('actions', document.getElementById('side-panel-body'));
  showToast('Action item saved', 'success');
}

function deleteActionItem(i) {
  v2momActionItems.splice(i, 1);
  renderSidePanelContent('actions', document.getElementById('side-panel-body'));
}

// ═══════════════════════════════════════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════════════════════════════════════

function openImportModal() {
  const modal = document.getElementById('v2mom-import-modal');
  if (modal) modal.style.display = 'flex';
}
function closeImportModal() {
  const modal = document.getElementById('v2mom-import-modal');
  if (modal) modal.style.display = 'none';
}

function openPreviewModal() {
  const modal = document.getElementById('v2mom-preview-modal');
  if (modal) modal.style.display = 'flex';
}
function closePreviewModal() {
  const modal = document.getElementById('v2mom-preview-modal');
  if (modal) modal.style.display = 'none';
}

function openCloseQuarterModal() {
  const modal = document.getElementById('v2mom-close-quarter-modal');
  if (modal) modal.style.display = 'flex';
}
function closeCloseQuarterModal() {
  const modal = document.getElementById('v2mom-close-quarter-modal');
  if (modal) modal.style.display = 'none';
}
function confirmCloseQuarter() {
  showToast('Close Quarter — coming soon', 'success');
  closeCloseQuarterModal();
}

function openDrawer() {
  document.getElementById('v2mom-drawer-overlay').classList.add('open');
  document.getElementById('v2mom-drawer').classList.add('open');
}
function closeDrawer() {
  document.getElementById('v2mom-drawer-overlay').classList.remove('open');
  document.getElementById('v2mom-drawer').classList.remove('open');
}

// ═══════════════════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════════════════

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4000);
}

// ═══════════════════════════════════════════════════════════════════════════
// FEATURE MODAL
// ═══════════════════════════════════════════════════════════════════════════

// Helper: Get status colors for pills
function getStatusColors(status) {
  if (!status) return { bg: '#E9ECEF', color: '#495057' }; // default gray

  // Normalize to lowercase with hyphens
  const normalized = status.toLowerCase().replace(/\s+/g, '-');

  const colorMap = {
    'on-track': { bg: '#D4EDDA', color: '#1A6B35' },
    'watch': { bg: '#FFF3CD', color: '#856404' },
    'at-risk': { bg: '#FFF3CD', color: '#856404' },
    'off-track': { bg: '#F8D7DA', color: '#842029' },
    'blocked': { bg: '#F8D7DA', color: '#842029' },
    'not-started': { bg: '#E9ECEF', color: '#495057' },
    'completed': { bg: '#D1ECF1', color: '#0C5460' },
    'shipped': { bg: '#D1ECF1', color: '#0C5460' },
    'released': { bg: '#D1ECF1', color: '#0C5460' }
  };

  return colorMap[normalized] || { bg: '#E9ECEF', color: '#495057' };
}

function openFeatureModal(feature) {
  // Close any existing modal first
  closeFeatureModal();

  // Create modal overlay
  const modal = document.createElement('div');
  modal.id = 'feature-modal';
  modal.className = 'kb-modal-overlay';
  modal.onclick = (e) => { if (e.target === modal) closeFeatureModal(); };

  // Create modal content
  const modalContent = document.createElement('div');
  modalContent.className = 'kb-modal';

  // Header
  const header = document.createElement('div');
  header.style.cssText = 'padding: 1.5rem; border-bottom: 1px solid #e5e7eb; display: flex; justify-content: space-between; align-items: flex-start;';

  const headerContent = document.createElement('div');
  const projectLabel = document.createElement('div');
  projectLabel.style.cssText = 'font-size: 0.75rem; font-weight: 700; color: #3b5fc0; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.5rem;';
  projectLabel.textContent = 'PROJECT';

  const title = document.createElement('h2');
  title.style.cssText = 'font-size: 1.25rem; font-weight: 700; color: #1f2937; margin: 0;';
  title.textContent = feature.name;

  headerContent.appendChild(projectLabel);
  headerContent.appendChild(title);

  const closeBtn = document.createElement('button');
  closeBtn.style.cssText = 'background: none; border: none; font-size: 1.5rem; color: #6b7280; cursor: pointer; padding: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;';
  closeBtn.textContent = '×';
  closeBtn.onclick = closeFeatureModal;

  header.appendChild(headerContent);
  header.appendChild(closeBtn);

  // Body
  const body = document.createElement('div');
  body.className = 'kb-modal-body';

  // V2MOM Banner (full width) - light lavender background to match source
  if (feature.v2mom) {
    const v2momBanner = document.createElement('div');
    v2momBanner.style.cssText = 'background: rgb(238, 242, 255); padding: 1rem 1.5rem; margin: -16px -20px 1.5rem -20px; border-left: 4px solid #6366f1;';

    const sectionLabel = document.createElement('div');
    sectionLabel.style.cssText = 'font-size: 0.65rem; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 0.5rem;';
    sectionLabel.textContent = 'V2MOM & SUMMARY';

    const v2momText = document.createElement('div');
    v2momText.style.cssText = 'color: #4338ca; font-size: 1.125rem; font-weight: 700; letter-spacing: 0.025em;';
    v2momText.textContent = feature.v2mom;

    v2momBanner.appendChild(sectionLabel);
    v2momBanner.appendChild(v2momText);
    body.appendChild(v2momBanner);
  } else {
    const sectionLabel = document.createElement('div');
    sectionLabel.style.cssText = 'font-size: 0.75rem; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.75rem;';
    sectionLabel.textContent = 'V2MOM & Summary';
    body.appendChild(sectionLabel);
  }

  // Description
  if (feature.description) {
    const desc = document.createElement('p');
    desc.style.cssText = 'font-size: 0.875rem; color: #4b5563; line-height: 1.6; margin-bottom: 1.5rem;';
    desc.textContent = feature.description;
    body.appendChild(desc);
  }

  // Owners section - show Team with Product Manager
  if (feature.team || feature.pm || feature.em) {
    const ownersSection = document.createElement('div');
    ownersSection.style.cssText = 'margin-bottom: 1.5rem;';

    const sectionLabel = document.createElement('div');
    sectionLabel.style.cssText = 'font-size: 0.75rem; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.75rem;';
    sectionLabel.textContent = 'OWNERS';

    const ownersList = document.createElement('div');
    ownersList.style.cssText = 'display: flex; flex-direction: column; gap: 0.5rem;';

    // Show Team first (always show if exists)
    if (feature.team) {
      const teamRow = document.createElement('div');
      teamRow.style.cssText = 'display: flex; gap: 0.5rem; font-size: 0.875rem;';
      teamRow.innerHTML = `<span style="color: #3b5fc0; font-weight: 600;">Team:</span><span style="color: #1f2937;">${feature.team}</span>`;
      ownersList.appendChild(teamRow);
    }

    // Show Product Manager (renamed from Product Owner)
    if (feature.pm) {
      const pmRow = document.createElement('div');
      pmRow.style.cssText = 'display: flex; gap: 0.5rem; font-size: 0.875rem;';
      pmRow.innerHTML = `<span style="color: #3b5fc0; font-weight: 600;">Product Manager:</span><span style="color: #1f2937;">${feature.pm}</span>`;
      ownersList.appendChild(pmRow);
    }

    if (feature.em) {
      const emRow = document.createElement('div');
      emRow.style.cssText = 'display: flex; gap: 0.5rem; font-size: 0.875rem;';
      emRow.innerHTML = `<span style="color: #3b5fc0; font-weight: 600;">EM:</span><span style="color: #1f2937;">${feature.em}</span>`;
      ownersList.appendChild(emRow);
    }

    ownersSection.appendChild(sectionLabel);
    ownersSection.appendChild(ownersList);
    body.appendChild(ownersSection);
  }

  // Progress bar
  if (feature.progress !== undefined) {
    const progressSection = document.createElement('div');
    progressSection.style.cssText = 'margin-bottom: 1.5rem;';

    const progressBg = document.createElement('div');
    progressBg.style.cssText = 'width: 100%; height: 8px; background: #e5e7eb; border-radius: 4px; overflow: hidden; margin-bottom: 0.5rem;';

    const progressBar = document.createElement('div');
    progressBar.style.cssText = `width: ${feature.progress}%; height: 100%; background: #3b5fc0;`;

    const progressText = document.createElement('div');
    progressText.style.cssText = 'font-size: 0.875rem; color: #6b7280; text-align: right; font-weight: 600;';
    progressText.textContent = `${feature.progress}% complete`;

    progressBg.appendChild(progressBar);
    progressSection.appendChild(progressBg);
    progressSection.appendChild(progressText);
    body.appendChild(progressSection);
  }

  // Status section
  const statusSection = document.createElement('div');
  statusSection.style.cssText = 'margin-bottom: 1.5rem;';

  const statusLabel = document.createElement('div');
  statusLabel.style.cssText = 'font-size: 0.75rem; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.75rem;';
  statusLabel.textContent = 'Status';

  const statusGrid = document.createElement('div');
  statusGrid.style.cssText = 'display: grid; grid-template-columns: 1fr; gap: 1.5rem;';

  // Health dropdown - editable
  const healthRow = document.createElement('div');
  const healthLabel = document.createElement('div');
  healthLabel.style.cssText = 'font-size: 0.875rem; color: #6b7280; margin-bottom: 0.375rem; font-weight: 500;';
  healthLabel.textContent = 'Health';

  const healthSelect = document.createElement('select');
  healthSelect.style.cssText = 'width: 100%; background: #f3f4f6; color: #4b5563; padding: 0.625rem 2.5rem 0.625rem 0.875rem; border: 1px solid #d1d5db; border-radius: 6px; font-size: 0.875rem; font-weight: 500; cursor: pointer; appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\'%3E%3Cpath fill=\'%236b7280\' d=\'M6 9L1 4h10z\'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 0.75rem center;';

  const healthOptions = ['— not set —', 'Not Started', 'On Track', 'Watch', 'Blocked', 'On Hold', 'Completed', 'Canceled', 'Carry-Over', 'Discovery', 'Requested'];
  healthOptions.forEach(opt => {
    const option = document.createElement('option');
    option.value = opt;
    option.textContent = opt;
    if (opt === feature.status || (opt === 'Not Started' && !feature.status)) {
      option.selected = true;
    }
    healthSelect.appendChild(option);
  });

  healthSelect.onchange = () => {
    showToast(`Health updated to: ${healthSelect.value}`, 'success');
  };

  healthRow.appendChild(healthLabel);
  healthRow.appendChild(healthSelect);

  statusGrid.appendChild(healthRow);
  statusSection.appendChild(statusLabel);
  statusSection.appendChild(statusGrid);
  body.appendChild(statusSection);

  // Epics section
  if (feature.epics && feature.epics.length > 0) {
    const epicsSection = document.createElement('div');
    epicsSection.style.cssText = 'margin-bottom: 1.5rem;';

    const epicsLabel = document.createElement('div');
    epicsLabel.style.cssText = 'font-size: 0.75rem; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.75rem;';
    epicsLabel.textContent = `Epics (${feature.epics.length})`;

    const epicsList = document.createElement('div');
    epicsList.style.cssText = 'display: flex; flex-direction: column; gap: 0.75rem;';

    feature.epics.forEach(epic => {
      const epicCard = document.createElement('div');
      // Check if epic ID looks like a real Salesforce ID (starts with 'a' and is 15 or 18 chars)
      const isRealId = epic.id && /^[a-zA-Z0-9]{15,18}$/.test(epic.id) && !epic.id.startsWith('epic');
      const cursorStyle = isRealId ? 'pointer' : 'default';
      epicCard.style.cssText = `background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 8px; padding: 0.625rem; cursor: ${cursorStyle}; transition: all 0.2s; overflow: hidden;`;

      if (isRealId) {
        epicCard.onclick = () => {
          // Open GUS epic URL - construct from epic ID
          window.open(`https://gus.lightning.force.com/lightning/r/ADM_Epic__c/${epic.id}/view`, '_blank');
        };
      }
      if (isRealId) {
        epicCard.onmouseover = () => {
          epicCard.style.background = '#e5e7eb';
          epicCard.style.borderColor = '#3b5fc0';
        };
        epicCard.onmouseout = () => {
          epicCard.style.background = '#f3f4f6';
          epicCard.style.borderColor = '#e5e7eb';
        };
      }

      const epicHeader = document.createElement('div');
      epicHeader.style.cssText = 'display: flex; align-items: flex-start; gap: 0.5rem; margin-bottom: 6px;';

      const dot = document.createElement('span');
      dot.style.cssText = 'width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; margin-top: 0.25rem;';
      if (epic.health === 'Green') dot.style.background = '#22c55e';
      else if (epic.health === 'Yellow') dot.style.background = '#f59e0b';
      else if (epic.health === 'Red') dot.style.background = '#ef4444';
      else dot.style.background = '#d1d5db';

      const epicName = document.createElement('div');
      epicName.style.cssText = 'flex: 1; font-size: 0.875rem; font-weight: 600; color: #1f2937; line-height: 1.4; word-wrap: break-word; overflow-wrap: break-word; min-width: 0;';
      epicName.textContent = epic.name;

      epicHeader.appendChild(dot);
      epicHeader.appendChild(epicName);
      epicCard.appendChild(epicHeader);

      // Bottom row: status pill + progress bar + percentage
      const epicProgress = epic.progress !== undefined ? epic.progress : 0;
      const epicCardBottom = document.createElement('div');
      epicCardBottom.className = 'epic-card-bottom';
      epicCardBottom.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-top: 6px;';

      // Status pill (fixed width, left side)
      if (epic.status) {
        const statusBadge = document.createElement('span');
        statusBadge.className = 'epic-status-pill';
        const statusColors = getStatusColors(epic.status);
        statusBadge.style.cssText = `flex: 0 0 auto; background: ${statusColors.bg}; color: ${statusColors.color}; font-size: 11px; padding: 2px 8px; border-radius: 4px; font-weight: 600; white-space: nowrap;`;
        statusBadge.textContent = epic.status;
        epicCardBottom.appendChild(statusBadge);
      }

      // Progress track (fills remaining space)
      const epicProgressTrack = document.createElement('div');
      epicProgressTrack.className = 'epic-progress-track';
      epicProgressTrack.style.cssText = 'flex: 1; height: 4px; background: #E0E0E0; border-radius: 2px; overflow: hidden;';

      const epicProgressFill = document.createElement('div');
      epicProgressFill.className = 'epic-progress-fill';
      epicProgressFill.style.cssText = `height: 4px; background: #3DB0CF; border-radius: 2px; width: ${epicProgress}%;`;

      epicProgressTrack.appendChild(epicProgressFill);
      epicCardBottom.appendChild(epicProgressTrack);

      // Percentage label (fixed width, right side)
      const epicPctLabel = document.createElement('span');
      epicPctLabel.className = 'epic-pct-label';
      epicPctLabel.style.cssText = 'flex: 0 0 auto; font-size: 12px; color: #666; min-width: 36px; text-align: right;';
      epicPctLabel.textContent = `${epicProgress}%`;
      epicCardBottom.appendChild(epicPctLabel);

      epicCard.appendChild(epicCardBottom);

      epicsList.appendChild(epicCard);
    });

    // Check if any epics have fake IDs
    const hasFakeIds = feature.epics.some(e => e.id && e.id.startsWith('epic'));

    epicsSection.appendChild(epicsLabel);
    epicsSection.appendChild(epicsList);

    if (hasFakeIds) {
      const note = document.createElement('div');
      note.style.cssText = 'font-size: 0.75rem; color: #9ca3af; font-style: italic; margin-top: 0.5rem; padding: 0.5rem; background: #fef3c7; border-left: 3px solid #f59e0b; border-radius: 4px;';
      note.textContent = '⚠️ Sample epic data. Run the GUS refresh script to fetch real epics with working links.';
      epicsSection.appendChild(note);
    }

    body.appendChild(epicsSection);
  }

  // Resources section
  const resourcesSection = document.createElement('div');
  resourcesSection.style.cssText = 'margin-bottom: 1.5rem;';

  const resourcesLabel = document.createElement('div');
  resourcesLabel.style.cssText = 'font-size: 0.75rem; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.75rem;';
  resourcesLabel.textContent = 'Resources';

  const resourcesContent = document.createElement('div');
  resourcesContent.style.cssText = 'font-size: 0.875rem; color: #6b7280; font-style: italic;';
  resourcesContent.textContent = 'Product Business Doc (PBD) — Not yet linked';

  resourcesSection.appendChild(resourcesLabel);
  resourcesSection.appendChild(resourcesContent);
  body.appendChild(resourcesSection);

  // Footer: Open in GUS button (open portfolio if feature doesn't have gus_id)
  const footer = document.createElement('div');
  footer.style.cssText = 'padding: 1.5rem; border-top: 1px solid #e5e7eb; display: flex; justify-content: flex-end;';

  // Determine GUS URL
  let gusUrl = null;
  let gusLabel = 'Open in GUS';

  if (feature.gus_id) {
    // Feature has a GUS ID - link to it directly (assuming ADM_Work__c)
    gusUrl = `https://gus.lightning.force.com/lightning/r/ADM_Work__c/${feature.gus_id}/view`;
  } else if (feature.portfolio_id) {
    // Feature doesn't have GUS ID, try portfolio
    const portfolio = (kanbanData.portfolios || []).find(p => p.id === feature.portfolio_id);
    if (portfolio?.gus_id) {
      gusUrl = `https://gus.lightning.force.com/lightning/r/Investment__c/${portfolio.gus_id}/view`;
      gusLabel = 'Open Portfolio in GUS';
    }
  }

  if (gusUrl) {
    const gusBtn = document.createElement('button');
    gusBtn.style.cssText = 'background: #3b5fc0; color: white; padding: 0.75rem 1.5rem; border: none; border-radius: 6px; font-size: 0.875rem; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 0.5rem; transition: background 0.2s;';
    gusBtn.onmouseover = () => gusBtn.style.background = '#2d4a99';
    gusBtn.onmouseout = () => gusBtn.style.background = '#3b5fc0';
    gusBtn.innerHTML = `${gusLabel} <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="white" stroke-width="2"><path d="M10 2h4v4M14 2l-6 6M7 3H4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3"/></svg>`;
    gusBtn.onclick = () => window.open(gusUrl, '_blank');
    footer.appendChild(gusBtn);
  }

  modalContent.appendChild(header);
  modalContent.appendChild(body);
  modalContent.appendChild(footer);

  modal.appendChild(modalContent);
  document.body.appendChild(modal);
}

function closeFeatureModal() {
  const modal = document.getElementById('feature-modal');
  if (modal && modal.parentNode) {
    modal.parentNode.removeChild(modal);
  }
}

// Make functions global
window.appSwitchTab = appSwitchTab;
window.openSidePanel = openSidePanel;
window.closeSidePanel = closeSidePanel;
window.openImportModal = openImportModal;
window.closeImportModal = closeImportModal;
window.openPreviewModal = openPreviewModal;
window.closePreviewModal = closePreviewModal;
window.openCloseQuarterModal = openCloseQuarterModal;
window.closeCloseQuarterModal = closeCloseQuarterModal;
window.confirmCloseQuarter = confirmCloseQuarter;
window.openDrawer = openDrawer;
window.closeDrawer = closeDrawer;
// ─── Owner Accountability helpers ────────────────────────────────────────────

let _nudgeOwnerData = null;

function _acctStatusBubbles(owner) {
  const slots = [
    { count: owner.G,     cls: 'acct-bubble-G' },
    { count: owner.Y,     cls: 'acct-bubble-Y' },
    { count: owner.R,     cls: 'acct-bubble-R' },
    { count: owner.P,     cls: 'acct-bubble-P' },
    { count: owner.blank, cls: 'acct-bubble-blank' }
  ].filter(s => s.count > 0);
  if (!slots.length) return '<span class="acct-bubble-none">—</span>';
  return `<span class="acct-bubbles">${slots.map(s =>
    `<span class="acct-bubble ${s.cls}">${s.count}</span>`
  ).join('')}</span>`;
}

function toggleAcctDetail(row, ownerIdx) {
  const existingDetail = row.nextElementSibling;
  if (existingDetail && existingDetail.classList.contains('acct-detail-row')) {
    existingDetail.remove();
    return;
  }
  const acctData = window._acctData || [];
  const owner = acctData[ownerIdx];
  if (!owner || !owner.measures || !owner.measures.length) return;
  const activeQ = v2momData.active_quarter || 'q1';
  const measuresHtml = owner.measures.map(m => {
    const colorMap = { G: '#16a34a', Y: '#ca8a04', R: '#dc2626', P: '#7c3aed', '-': '#9ca3af' };
    const status = m[activeQ] || '-';
    const color = colorMap[status] || '#9ca3af';
    const truncated = m.name.length > 45 ? m.name.substring(0, 42) + '...' : m.name;
    return `<li class="acct-detail-item">
      <span class="acct-detail-dot" style="background:${color}"></span>
      <span class="acct-detail-id">${m.id || ''}</span>
      <span class="acct-detail-title" title="${escapeHtml(m.name)}">${escapeHtml(truncated)}</span>
    </li>`;
  }).join('');
  const detailRow = document.createElement('tr');
  detailRow.className = 'acct-detail-row';
  detailRow.innerHTML = `<td class="acct-detail-td" colspan="99">
    <ul class="acct-detail-list">${measuresHtml}</ul>
  </td>`;
  row.insertAdjacentElement('afterend', detailRow);
}

function openNudgeModal(idx) {
  const owners = window._acctOwners || [];
  if (!owners[idx]) return;
  const [owner, s] = owners[idx];
  _nudgeOwnerData = { name: owner, stats: s };
  const initials = owner.trim().split(' ').slice(0,2).map(w => w.charAt(0).toUpperCase()).join('');
  const existing = document.getElementById('acct-nudge-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'acct-nudge-modal';
  modal.className = 'nudge-modal-overlay';
  const firstName = owner.split(' ')[0];
  const msgText = `Hi ${firstName} 👋 — you have ${s.total} measure${s.total !== 1 ? 's' : ''} assigned in the FY27 Field Service V2MOM.` +
    (s.blank > 0 ? ` ${s.blank} ${s.blank !== 1 ? 'are' : 'is'} missing a Q1 status update.` : '') +
    (s.Y > 0 ? ` ${s.Y} ${s.Y !== 1 ? 'are' : 'is'} marked Watch/At Risk.` : '') +
    ` Please update your measures so the team has an accurate picture. Thanks!`;
  modal.innerHTML = `
    <div class="nudge-modal" onclick="event.stopPropagation()">
      <div class="nudge-modal-header">
        <div class="nudge-modal-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1e293b" stroke-width="2.5">
            <line x1="22" y1="2" x2="11" y2="13"/>
            <polygon points="22 2 15 22 11 13 2 9 22 2"/>
          </svg>
          <span>Nudge — ${escapeHtml(owner)}</span>
        </div>
        <button class="nudge-modal-close" onclick="document.getElementById('acct-nudge-modal').remove()" aria-label="Close">&times;</button>
      </div>
      <div class="nudge-modal-divider"></div>
      <div class="nudge-modal-stats">
        <div class="nudge-stat">
          <div class="nudge-stat-num">${s.total}</div>
          <div class="nudge-stat-label">TOTAL</div>
        </div>
        <div class="nudge-stat nudge-stat-orange">
          <div class="nudge-stat-num">${s.Y || 0}</div>
          <div class="nudge-stat-label">NEEDS ATTENTION</div>
        </div>
        <div class="nudge-stat nudge-stat-red">
          <div class="nudge-stat-num">${s.blank || 0}</div>
          <div class="nudge-stat-label">UPDATES DUE</div>
        </div>
      </div>
      <div class="nudge-modal-message-section">
        <div class="nudge-modal-label">Message Preview</div>
        <div class="nudge-modal-message" id="nudge-modal-msg">${escapeHtml(msgText)}</div>
      </div>
      <div class="nudge-modal-footer">
        <button class="nudge-cancel-btn" onclick="document.getElementById('acct-nudge-modal').remove()">Cancel</button>
        <button class="nudge-send-btn" id="nudge-modal-send-btn" onclick="sendNudge()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <line x1="22" y1="2" x2="11" y2="13"/>
            <polygon points="22 2 15 22 11 13 2 9 22 2"/>
          </svg>
          Send Nudge
        </button>
      </div>
      <div id="nudge-modal-result" style="display:none"></div>
    </div>`;
  modal.addEventListener('click', () => modal.remove());
  document.body.appendChild(modal);
}

async function sendNudge() {
  if (!_nudgeOwnerData) return;
  const btn = document.getElementById('nudge-modal-send-btn');
  const result = document.getElementById('nudge-modal-result');
  btn.disabled = true;
  btn.textContent = '⏳ Sending…';
  try {
    const res = await fetch('/api/v2mom/nudge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: _nudgeOwnerData.name,
        message: document.getElementById('nudge-modal-msg').textContent
      })
    });
    const data = await res.json();
    result.style.display = '';
    if (data.sent) {
      result.style.cssText = 'display:block;padding:12px;font-size:0.8rem;border-radius:6px;margin-top:8px;font-weight:600;background:#e6f4ea;color:#2e844a';
      result.textContent = '✅ Nudge posted to #field-service-fy27-v2mom';
      btn.style.display = 'none';
    } else {
      result.style.cssText = 'display:block;padding:12px;font-size:0.8rem;border-radius:6px;margin-top:8px;background:#fef2f2;color:#b91c1c';
      result.textContent = '⚠️ Slack delivery failed: ' + (data.error || 'unknown error');
      btn.disabled = false;
      btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right:5px"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Retry';
    }
  } catch(e) {
    result.style.cssText = 'display:block;padding:12px;font-size:0.8rem;border-radius:6px;margin-top:8px;background:#fef2f2;color:#b91c1c';
    result.textContent = 'Error: ' + (e.message || 'Send failed');
    btn.disabled = false;
    btn.textContent = 'Send Nudge';
  }
}

window.openMeasureDrawer = openMeasureDrawer;
window.openMethodDrawer = openMethodDrawer;
window.selectDrawerStatus = selectDrawerStatus;
window.saveDrawer = saveDrawer;
window.togglePriorQuarters = togglePriorQuarters;
window.openNudgeModal = openNudgeModal;
window.sendNudge = sendNudge;
window.toggleSummarySection = toggleSummarySection;
window.filterSummaryTab = filterSummaryTab;

// ── Google Sheets Sync ──────────────────────────────────────────────────────
function syncFromGoogleSheet() {
  const btn = event.target.closest('button');
  const origHTML = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20" style="animation:spin 1s linear infinite"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg><span>Syncing...</span>';

  fetch('/api/sync-from-google-sheet', { method: 'POST' })
    .then(r => r.json())
    .then(data => {
      if (data.success) {
        showToast('✓ Synced from Google Sheets', 'success');
        // Reload V2MOM data
        setTimeout(() => {
          loadV2MOMData();
          location.reload();
        }, 800);
      } else if (data.error === 'Not authenticated') {
        // Need to authenticate first
        showToast('Authentication required - opening login...', 'info');
        btn.disabled = false;
        btn.innerHTML = origHTML;
        // Open OAuth flow in popup
        const authWindow = window.open(data.auth_url, 'Google Auth', 'width=600,height=600');
        // Check if window closed (user completed auth)
        const checkClosed = setInterval(() => {
          if (authWindow.closed) {
            clearInterval(checkClosed);
            showToast('Authentication complete! Click Sync again.', 'success');
          }
        }, 1000);
      } else {
        showToast('✗ Sync failed: ' + (data.message || data.error), 'error');
        btn.disabled = false;
        btn.innerHTML = origHTML;
      }
    })
    .catch(err => {
      showToast('✗ Sync error: ' + err.message, 'error');
      btn.disabled = false;
      btn.innerHTML = origHTML;
    });
}
window.syncFromGoogleSheet = syncFromGoogleSheet;

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  closeSidePanel();
  closeDrawer();
  closeImportModal();
  closePreviewModal();
  closeCloseQuarterModal();
});
window.openFeatureModal = openFeatureModal;
window.closeFeatureModal = closeFeatureModal;
window.clearKanbanFilters = clearKanbanFilters;
window.filterList = filterList;

// ═══════════════════════════════════════════════════════════════════════════
// GUS FIELD MAPPING TAB
// ═══════════════════════════════════════════════════════════════════════════

function loadGUSMapping() {
  // This is a placeholder - you would populate this with actual GUS field mapping data
  // For now, the structure is in the HTML
  console.log('GUS Field Mapping loaded');
}

window.loadGUSMapping = loadGUSMapping;
window.drawGusmapSnake = drawGusmapSnake;

window.addEventListener('resize', () => {
  if (currentTab === 'gusmap') drawGusmapSnake();
});

// Draw on initial page load if gusmap tab is already active
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('tab-gusmap')?.classList.contains('active')) {
    requestAnimationFrame(drawGusmapSnake);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// KANBAN DRAG AND DROP
// ═══════════════════════════════════════════════════════════════════════════

function wireKanbanDragDrop(container, seedCols, seedItems) {
  let draggedCard = null;
  let sourceCell = null;
  let placeholder = null;

  // Attach dragstart to all cards
  container.querySelectorAll('.kb-card').forEach(card => {
    card.addEventListener('dragstart', (e) => {
      draggedCard = card;
      sourceCell = card.closest('.sl-cell');
      card.style.opacity = '0.4';
      e.dataTransfer.effectAllowed = 'move';
    });

    card.addEventListener('dragend', () => {
      if (draggedCard) draggedCard.style.opacity = '1';
      if (placeholder && placeholder.parentNode) {
        placeholder.parentNode.removeChild(placeholder);
      }
      container.querySelectorAll('.sl-cell').forEach(c => c.classList.remove('sl-cell--drag-over'));
      draggedCard = null;
      sourceCell = null;
      placeholder = null;
    });
  });

  // Attach dragover/drop to all cells
  container.querySelectorAll('.sl-cell').forEach(cell => {
    cell.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      
      if (!draggedCard) return;
      
      cell.classList.add('sl-cell--drag-over');
      
      // Create placeholder if it doesn't exist
      if (!placeholder) {
        placeholder = document.createElement('div');
        placeholder.className = 'kb-card-placeholder';
        placeholder.style.cssText = 'height: 60px; background: #e0e7ff; border: 2px dashed #3b5fc0; border-radius: 8px; margin-bottom: 0.75rem;';
      }
      
      // Insert placeholder
      if (placeholder.parentNode !== cell) {
        cell.appendChild(placeholder);
      }
    });

    cell.addEventListener('dragleave', (e) => {
      if (e.target === cell) {
        cell.classList.remove('sl-cell--drag-over');
      }
    });

    cell.addEventListener('drop', (e) => {
      e.preventDefault();
      cell.classList.remove('sl-cell--drag-over');
      
      if (!draggedCard || !sourceCell) return;
      
      const targetColId = cell.dataset.colId;
      const targetRowId = cell.dataset.rowId;
      const featureId = draggedCard.dataset.featureId;
      
      // Remove placeholder
      if (placeholder && placeholder.parentNode) {
        placeholder.parentNode.removeChild(placeholder);
      }
      
      // Move the card
      cell.appendChild(draggedCard);
      draggedCard.style.opacity = '1';
      
      // Call backend to persist the move
      doMoveProjectToPhase(featureId, targetColId, targetRowId);
    });
  });
}

function doMoveProjectToPhase(featureId, newPhaseId, programId) {
  const payload = {
    action: 'move_feature',
    feature_id: featureId,
    phase_id: newPhaseId,
    program_id: programId
  };
  
  callHandler(payload)
    .then(() => {
      showUndoToast('Feature moved successfully', () => {
        // Undo logic would go here
        console.log('Undo move for feature:', featureId);
      });
    })
    .catch(err => {
      console.error('Failed to move feature:', err);
      showToast('Failed to move feature', 'error');
    });
}

function showUndoToast(message, undoCallback) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  
  const toast = document.createElement('div');
  toast.className = 'toast toast-success';
  toast.innerHTML = `
    <span>${message}</span>
    <button onclick="this.parentElement.undoFn(); this.parentElement.remove();" style="margin-left: 1rem; padding: 0.25rem 0.75rem; background: #3b5fc0; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: 600;">Undo</button>
  `;
  toast.undoFn = undoCallback;
  
  container.appendChild(toast);
  
  setTimeout(() => {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  }, 5000);
}

function callHandler(body) {
  return callBackend(body);
}
