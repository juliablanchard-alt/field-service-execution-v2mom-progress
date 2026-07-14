// Execution Tab JavaScript

// Shared active status definition
const INACTIVE_STATUSES = ['Not Started', 'Completed', 'Released'];
const isActive = (status) => !INACTIVE_STATUSES.includes(status);

let executionSortColumn = 'health';
let executionSortDirection = 'asc';
let executionViewMode = 'projects'; // projects, epics, or both

// Load Execution Data - reuse kanban data
async function loadExecutionData() {
  try {
    console.log('loadExecutionData called');
    console.log('kanbanData exists:', typeof kanbanData !== 'undefined');
    console.log('kanbanData value:', window.kanbanData);

    // Wait for kanban data to be loaded if not already
    if (!window.kanbanData) {
      console.log('Kanban data not loaded, waiting for it...');

      // Wait up to 5 seconds for kanban data to load
      let attempts = 0;
      while (!window.kanbanData && attempts < 50) {
        await new Promise(resolve => setTimeout(resolve, 100));
        attempts++;
      }

      // If still not loaded after waiting, try loading it
      if (!window.kanbanData) {
        console.log('Kanban data still not loaded, calling loadKanbanData()...');
        if (typeof loadKanbanData === 'function') {
          await loadKanbanData();
        }
      }

      console.log('After waiting/loading, items count:', window.kanbanData?.items?.length);
    } else {
      console.log('Kanban data already loaded, items count:', window.kanbanData.features?.length);
    }

    if (!window.kanbanData || !window.kanbanData.features) {
      throw new Error('Kanban data not available');
    }

    // Hide loading, show content
    document.getElementById('execution-loading').style.display = 'none';
    document.getElementById('execution-filter-bar').style.display = 'block';
    document.getElementById('execution-summary-cards').style.display = 'grid';
    document.getElementById('execution-kpi-strip').style.display = 'block';
    document.getElementById('execution-table-wrap').style.display = 'block';

    // Populate filters
    populateExecutionFilters();

    // Render summary cards
    renderExecutionSummaryCards();

    // Render KPI cards
    renderExecutionKPIs();

    // Render table
    renderExecutionTable();

    // Set up view toggle
    setupViewToggle();

  } catch (error) {
    console.error('Error loading execution data:', error);
    const loadingEl = document.getElementById('execution-loading');
    loadingEl.textContent = '';
    const errorP = document.createElement('p');
    errorP.style.color = '#ef4444';
    errorP.textContent = 'Failed to load execution data';
    const detailP = document.createElement('p');
    detailP.style.fontSize = '0.875rem';
    detailP.style.color = '#6b7280';
    detailP.textContent = error.message;
    loadingEl.appendChild(errorP);
    loadingEl.appendChild(detailP);
  }
}

// Set up VIEW toggle (Projects | Epics | Both)
function setupViewToggle() {
  const buttons = document.querySelectorAll('.exec-view-btn');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      // Update active state
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      // Update view mode
      executionViewMode = btn.dataset.view;

      // Update column header
      updateColumnHeader();

      // Re-render table
      renderExecutionTable();
    });
  });
}

// Update column header based on view mode
function updateColumnHeader() {
  const header = document.querySelector('.col-epic-project span');
  if (!header) return;

  if (executionViewMode === 'projects') {
    header.textContent = 'Project';
  } else if (executionViewMode === 'epics') {
    header.textContent = 'Epic';
  } else {
    header.textContent = 'Epic / Project';
  }
}

// Populate filter dropdowns - reuse kanban data
function populateExecutionFilters() {
  if (!window.kanbanData) return;

  // Portfolio dropdown
  const portfolioSelect = document.getElementById('exec-filter-portfolio');
  portfolioSelect.innerHTML = '<option value="">All Portfolios</option>';
  (window.kanbanData.portfolios || []).forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    portfolioSelect.appendChild(opt);
  });

  // Programs dropdown - initially populate with all programs
  populateExecutionProgramsDropdown('');

  // Add portfolio change handler
  portfolioSelect.addEventListener('change', () => {
    const portId = portfolioSelect.value;
    populateExecutionProgramsDropdown(portId);
    document.getElementById('exec-filter-program').value = '';
    renderExecutionSummaryCards();
    renderExecutionKPIs();
    renderExecutionTable();
  });

  // Health dropdown
  const healthSelect = document.getElementById('exec-filter-health');
  healthSelect.innerHTML = '<option value="">All Health</option>';
  ['On Track', 'At Risk', 'Off Track'].forEach(health => {
    const opt = document.createElement('option');
    opt.value = health;
    opt.textContent = health;
    healthSelect.appendChild(opt);
  });

  // Status dropdown
  const statusSelect = document.getElementById('exec-filter-status');
  statusSelect.innerHTML = '<option value="">All Status</option>';
  (window.kanbanData.columns || []).forEach(col => {
    const opt = document.createElement('option');
    opt.value = col.id;
    opt.textContent = col.name;
    statusSelect.appendChild(opt);
  });

  // Teams, PMs, Release - extract from items
  const teams = new Set();
  const pms = new Set();
  const releases = new Set();

  (window.kanbanData.features || []).forEach(item => {
    if (item.team) teams.add(item.team);
    if (item.pm) pms.add(item.pm);
    if (item.release || item.sprint) releases.add(item.release || item.sprint);
  });

  populateSelect('exec-filter-team', teams, 'All Teams');
  populateSelect('exec-filter-pm', pms, 'All PMs');
  populateSelect('exec-filter-release', releases, 'All Releases');
}

function populateExecutionProgramsDropdown(portfolioId) {
  const programSelect = document.getElementById('exec-filter-program');
  programSelect.innerHTML = '';

  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = 'All Programs';
  programSelect.appendChild(allOpt);

  let programs = window.kanbanData.programs || [];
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

function populateSelect(id, values, defaultText) {
  const select = document.getElementById(id);
  if (!select) return;

  select.innerHTML = '';
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = defaultText;
  select.appendChild(defaultOption);

  Array.from(values).sort().forEach(value => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  });
}

// Render summary cards
function renderExecutionSummaryCards() {
  if (!window.kanbanData) return;

  // Get portfolio/program filters ONLY (same as Kanban tab uses)
  const portfolioId = document.getElementById('exec-filter-portfolio')?.value || '';
  const programId = document.getElementById('exec-filter-program')?.value || '';

  // Filter programs by portfolio (same logic as Kanban)
  let programs = window.kanbanData.programs || [];
  if (portfolioId) {
    programs = programs.filter(p => p.portfolio_id === portfolioId);
  }
  if (programId) {
    programs = programs.filter(p => p.id === programId);
  }

  // Filter ALL features by the filtered programs (not just active phase items)
  const programIds = new Set(programs.map(p => p.id));
  const allFeatures = (window.kanbanData.features || []).filter(f => programIds.has(f.program_id));

  // Count health by hierarchy level
  const programHealth = { total: programs.length, 'Not Started': 0, 'On Track': 0, 'At Risk': 0, 'Off Track': 0, 'Completed': 0 };
  const projectHealth = { total: allFeatures.length, 'Not Started': 0, 'On Track': 0, 'At Risk': 0, 'Off Track': 0, 'Completed': 0 };
  const epicHealth = { total: 0, 'Not Started': 0, 'On Track': 0, 'At Risk': 0, 'Off Track': 0, 'Completed': 0 };

  // Count program health from program.health field
  programs.forEach(p => {
    const health = p.health || 'On Track';
    programHealth[health] = (programHealth[health] || 0) + 1;
  });

  // Count project health from feature.health field
  allFeatures.forEach(f => {
    const health = f.health || 'On Track';
    projectHealth[health] = (projectHealth[health] || 0) + 1;

    // Count epics and their health from epic.health field
    if (f.epics && f.epics.length > 0) {
      f.epics.forEach(e => {
        epicHealth.total++;
        const epicHealthStatus = e.health || e.status || 'On Track';
        // Map status to health
        let healthKey = 'On Track';
        if (epicHealthStatus.includes('Not Started')) healthKey = 'Not Started';
        else if (epicHealthStatus.includes('Blocked')) healthKey = 'Off Track';
        else if (epicHealthStatus.includes('At Risk')) healthKey = 'At Risk';
        else if (epicHealthStatus.includes('Complete') || epicHealthStatus.includes('Shipped')) healthKey = 'Completed';
        epicHealth[healthKey] = (epicHealth[healthKey] || 0) + 1;
      });
    }
  });

  const healthOrder = ['Not Started', 'On Track', 'At Risk', 'Off Track', 'Completed'];
  const healthColors = {
    'Not Started': '#9ca3af',
    'On Track': '#22c55e',
    'At Risk': '#f59e0b',
    'Off Track': '#ef4444',
    'Completed': '#3b82f6'
  };

  const renderCard = (title, data) => {
    const rows = healthOrder.map(health => {
      const count = data[health] || 0;
      const pct = data.total > 0 ? Math.round((count / data.total) * 100) : 0;
      return `
        <div class="exec-summary-row">
          <span class="exec-summary-dot" style="background:${healthColors[health]}"></span>
          <span class="exec-summary-label">${health}</span>
          <div class="exec-summary-bar-container">
            <div class="exec-summary-bar-fill" style="width:${pct}%;background:${healthColors[health]}"></div>
          </div>
          <span class="exec-summary-pct">${pct}%</span>
          <span class="exec-summary-count">${count}</span>
        </div>
      `;
    }).join('');

    return `
      <div class="exec-summary-card-header">
        <span class="exec-summary-card-title">${title}</span>
        <span class="exec-summary-card-total">${data.total}</span>
      </div>
      ${rows}
    `;
  };

  document.getElementById('execution-summary-programs').innerHTML = renderCard('Programs', programHealth);
  document.getElementById('execution-summary-projects').innerHTML = renderCard('Projects', projectHealth);
  document.getElementById('execution-summary-epics').innerHTML = renderCard('Epics', epicHealth);
}

// Render KPI cards
function renderExecutionKPIs() {
  if (!window.kanbanData) return;

  const filtered = getFilteredExecutionData();

  // Extract all epics from filtered projects and filter by active status
  const allEpics = [];
  filtered.forEach(project => {
    if (project.epics && project.epics.length > 0) {
      project.epics.forEach(epic => {
        const epicStatus = epic.status || 'On Track';
        if (isActive(epicStatus)) {
          allEpics.push({
            ...epic,
            progress: epic.progress || 0,
            health: epic.status || 'On Track'
          });
        }
      });
    }
  });

  const total = allEpics.length;
  const avgDone = total > 0 ? Math.round(allEpics.reduce((sum, epic) => sum + (epic.progress || 0), 0) / total) : 0;
  const onTrack = allEpics.filter(epic => epic.health === 'On Track').length;
  const atRisk = allEpics.filter(epic => epic.health === 'At Risk' || epic.health === 'Watch').length;
  const offTrack = allEpics.filter(epic => epic.health === 'Off Track' || epic.health === 'Blocked').length;
  const completed = 0; // Completed items are excluded from active filter

  const container = document.getElementById('execution-kpi-cards');
  container.innerHTML = `
    <div class="exec-kpi-card">
      <div class="exec-kpi-num">${total}</div>
      <div class="exec-kpi-label">Total Active Epics</div>
    </div>
    <div class="exec-kpi-card">
      <div class="exec-kpi-num">${avgDone}%</div>
      <div class="exec-kpi-label">% Done (Avg)</div>
    </div>
    <div class="exec-kpi-card">
      <div class="exec-kpi-num" style="color:#22c55e;">${onTrack}</div>
      <div class="exec-kpi-label">On Track</div>
    </div>
    <div class="exec-kpi-card">
      <div class="exec-kpi-num" style="color:#f59e0b;">${atRisk}</div>
      <div class="exec-kpi-label">At Risk</div>
    </div>
    <div class="exec-kpi-card">
      <div class="exec-kpi-num" style="color:#ef4444;">${offTrack}</div>
      <div class="exec-kpi-label">Off Track</div>
    </div>
    <div class="exec-kpi-card">
      <div class="exec-kpi-num" style="color:#3b82f6;">${completed}</div>
      <div class="exec-kpi-label">Completed</div>
    </div>
  `;
}

// Get filtered data - filter kanban items to execution phase
function getFilteredExecutionData() {
  if (!window.kanbanData || !window.kanbanData.features) return [];

  const portfolio = document.getElementById('exec-filter-portfolio')?.value || '';
  const program = document.getElementById('exec-filter-program')?.value || '';
  const health = document.getElementById('exec-filter-health')?.value || '';
  const status = document.getElementById('exec-filter-status')?.value || '';
  const team = document.getElementById('exec-filter-team')?.value || '';
  const pm = document.getElementById('exec-filter-pm')?.value || '';
  const release = document.getElementById('exec-filter-release')?.value || '';

  // Filter to active items using shared definition
  return window.kanbanData.features.filter(item => {
    // Exclude non-active statuses
    const itemStatus = item.status || item.phase_name || '';
    if (!isActive(itemStatus)) return false;

    // Apply portfolio filter by traversing program → portfolio
    if (portfolio) {
      const itemProgram = (window.kanbanData.programs || []).find(p => p.id === item.program_id);
      if (!itemProgram || itemProgram.portfolio_id !== portfolio) return false;
    }

    // Apply other filters
    if (program && item.program_id !== program) return false;
    if (health && item.health !== health) return false;
    if (status && item.phase_id !== status) return false;
    if (team && item.team !== team) return false;
    if (pm && item.pm !== pm) return false;
    if (release && (item.release || item.sprint) !== release) return false;

    return true;
  });
}

// Render table with collapsible program headers
function renderExecutionTable() {
  if (!window.kanbanData) return;

  const filtered = getFilteredExecutionData();

  // Transform data based on view mode
  let dataToShow = [];
  if (executionViewMode === 'projects') {
    dataToShow = filtered; // Show projects
  } else if (executionViewMode === 'epics') {
    // Flatten all epics from all projects
    filtered.forEach(project => {
      if (project.epics && project.epics.length > 0) {
        project.epics.forEach(epic => {
          dataToShow.push({
            ...epic,
            program_id: project.program_id,
            project_name: project.name,
            team: project.team,
            pm: epic.owner || project.pm,
            release: epic.scheduled_build || project.release,
            health: epic.status || 'On Track',
            progress: 0,
            last_updated: '',
            isEpic: true
          });
        });
      }
    });
  } else { // both
    // Will handle in rendering loop - projects with nested epics
    dataToShow = filtered;
  }

  const sorted = sortExecutionData(dataToShow);
  const grouped = groupByProgram(sorted);

  const tbody = document.getElementById('execution-table-body');
  tbody.innerHTML = '';

  let programIndex = 0; // Track program row index for alternating colors

  Object.entries(grouped).forEach(([programId, items]) => {
    // Get program info
    const program = (window.kanbanData.programs || []).find(r => r.id === programId);
    const programName = program ? program.name : '—';
    const programTier = program ? (program.tier || 3) : 3;
    const programGusUrl = program && program.gus_id ? `https://gus.lightning.force.com/${program.gus_id}` : '#';

    // Calculate program-level health
    const healthCounts = {};
    items.forEach(item => {
      const h = item.health || 'On Track';
      healthCounts[h] = (healthCounts[h] || 0) + 1;
    });
    let programHealth = 'On Track';
    if (healthCounts['Off Track'] > 0) programHealth = 'Off Track';
    else if (healthCounts['Watch'] > 0 || healthCounts['At Risk'] > 0) programHealth = 'Watch';

    // Create program header row
    const headerRow = document.createElement('tr');
    const isEven = programIndex % 2 === 0;
    headerRow.className = `exec-program-header-row ${isEven ? 'row-even' : 'row-odd'}`;
    headerRow.style.setProperty('--health-color', getHealthColor(programHealth));
    headerRow.dataset.programId = programId;
    programIndex++; // Increment for next program

    // Column 1: PROGRAM - toggle + dot + name + count badge
    const programCell = headerRow.insertCell();
    programCell.className = 'exec-td col-program';
    programCell.innerHTML = `
      <div class="program-header-content">
        <svg class="exec-chevron collapsed" viewBox="0 0 16 16" fill="currentColor">
          <path d="M4.427 9.573l3.396-3.396a.25.25 0 01.354 0l3.396 3.396a.25.25 0 01-.177.427H4.604a.25.25 0 01-.177-.427z"/>
        </svg>
        <span class="exec-tier-dot exec-tier-${programTier}"></span>
        <span class="exec-program-name">
          <a href="${programGusUrl}" class="exec-program-link" target="_blank">${escapeHtml(programName)}</a>
        </span>
        <span class="program-count-badge">${items.length}</span>
      </div>
    `;

    // Columns 2-6: empty
    headerRow.insertCell().className = 'exec-td col-epic-project';
    headerRow.insertCell().className = 'exec-td col-team';
    headerRow.insertCell().className = 'exec-td col-owner';
    headerRow.insertCell().className = 'exec-td col-sprint-release';
    headerRow.insertCell().className = 'exec-td col-pct-done';

    // Column 7: HEALTH - health pill aligned under header
    const healthCell = headerRow.insertCell();
    healthCell.className = 'exec-td col-health';
    healthCell.innerHTML = `
      <span class="exec-health-badge exec-health-${getHealthClass(programHealth)}">
        <span class="exec-health-dot"></span>
        ${escapeHtml(programHealth)}
      </span>
    `;

    // Column 8: UPDATED - empty
    headerRow.insertCell().className = 'exec-td col-last-updated';

    headerRow.onclick = () => toggleProgramCollapse(programId);
    tbody.appendChild(headerRow);

    // Create project rows (collapsed by default) with nested epics
    items.forEach((project) => {
      const projectId = project.id || project.gus_id;
      const projectGusUrl = project.gus_id ? `https://gus.lightning.force.com/${project.gus_id}` : '#';
      const epicCount = (project.epics || []).length;

      // Parse team names (comma-separated) - always use pills
      const teams = (project.team || '').split(',').map(t => t.trim()).filter(t => t);
      const teamCellContent = teams.length === 0 ? '—' :
        `<div class="team-cell">${teams.map(t => `<span class="team-pill">${escapeHtml(t)}</span>`).join('')}</div>`;

      // Parse owner names (comma-separated) - always use pills like teams, apply proper case
      const owners = (project.pm || '').split(',').map(o => o.trim()).filter(o => o);
      const ownerCellContent = owners.length === 0 ? '—' :
        `<div class="team-cell">${owners.map(o => `<span class="team-pill">${escapeHtml(toProperCase(o))}</span>`).join('')}</div>`;

      // Create PROJECT row
      const projectRow = document.createElement('tr');
      projectRow.className = 'exec-row exec-project-row hidden';
      projectRow.dataset.programId = programId;
      projectRow.dataset.projectId = projectId;

      projectRow.innerHTML = `
        <td class="exec-td col-program"></td>
        <td class="exec-td col-epic-project">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="toggle-icon-small" onclick="event.stopPropagation();toggleProjectCollapse('${projectId}')" style="cursor:pointer;">▶</span>
            <a href="${projectGusUrl}" class="exec-project-link" target="_blank" style="font-weight:600;color:#1f2937;">${escapeHtml(project.name || '')}</a>
            <span class="epic-count-inline" style="color:#6b7280;font-size:11px;">(${epicCount})</span>
          </div>
        </td>
        <td class="exec-td col-team">
          ${teamCellContent}
        </td>
        <td class="exec-td col-owner">
          ${ownerCellContent}
        </td>
        <td class="exec-td col-sprint-release">
          <span class="exec-sprint">${escapeHtml(project.release || '')}</span>
        </td>
        <td class="exec-td col-pct-done">
          <div class="exec-progress-cell">
            <div class="exec-progress-bar">
              <div class="exec-progress-fill" style="width:${project.progress || 0}%"></div>
            </div>
            <span class="exec-progress-pct">${project.progress || 0}%</span>
          </div>
        </td>
        <td class="exec-td col-health">
          <span class="exec-health-badge exec-health-${getHealthClass(project.health)}">
            <span class="exec-health-dot"></span>
            ${escapeHtml(project.health || 'On Track')}
          </span>
        </td>
        <td class="exec-td col-last-updated">
          <span class="exec-updated">${formatRelativeDate(project.last_modified || project.last_updated)}</span>
        </td>
      `;

      tbody.appendChild(projectRow);

      // Create EPIC rows under this project (collapsed by default)
      if (project.epics && project.epics.length > 0) {
        project.epics.forEach(epic => {
          const epicRow = document.createElement('tr');
          epicRow.className = 'exec-row exec-epic-row hidden';
          epicRow.dataset.programId = programId;
          epicRow.dataset.projectId = projectId;

          const epicGusUrl = epic.gus_id ? `https://gus.lightning.force.com/${epic.gus_id}` : '#';

          // Epic owner as pill
          const epicOwner = epic.owner ? toProperCase(epic.owner) : '';
          const epicOwnerContent = epicOwner ?
            `<div class="team-cell"><span class="team-pill">${escapeHtml(epicOwner)}</span></div>` : '—';

          epicRow.innerHTML = `
            <td class="exec-td col-program"></td>
            <td class="exec-td col-epic-project">
              <div class="exec-epic-name" style="padding-left: 32px;">
                <a href="${epicGusUrl}" class="exec-epic-link" target="_blank">${escapeHtml(epic.name || '')}</a>
              </div>
            </td>
            <td class="exec-td col-team">—</td>
            <td class="exec-td col-owner">
              ${epicOwnerContent}
            </td>
            <td class="exec-td col-sprint-release">
              <span class="exec-sprint">${escapeHtml(epic.scheduled_build || '')}</span>
            </td>
            <td class="exec-td col-pct-done">
              <div class="exec-progress-cell">
                <div class="exec-progress-bar">
                  <div class="exec-progress-fill" style="width:${epic.progress || 0}%"></div>
                </div>
                <span class="exec-progress-pct">${epic.progress || 0}%</span>
              </div>
            </td>
            <td class="exec-td col-health">
              <span class="exec-health-badge exec-health-${getHealthClass(epic.status)}">
                <span class="exec-health-dot"></span>
                ${escapeHtml(epic.status || 'On Track')}
              </span>
            </td>
            <td class="exec-td col-last-updated">
              <span class="exec-updated">—</span>
            </td>
          `;

          tbody.appendChild(epicRow);
        });
      }
    });
  });

  // Update sort indicators
  updateSortIndicators();

  // Set up Expand All toggle
  setupExpandAllToggle();
}

// Set up Expand All / Collapse All toggle
function setupExpandAllToggle() {
  const toggleLink = document.getElementById('exec-expand-all-toggle');
  if (!toggleLink) return;

  toggleLink.onclick = (e) => {
    e.preventDefault();
    const isExpandAll = toggleLink.textContent === 'Expand All';

    if (isExpandAll) {
      // Expand all programs
      document.querySelectorAll('.exec-program-header-row .exec-chevron').forEach(chevron => {
        chevron.classList.remove('collapsed');
      });
      // Show all project rows
      document.querySelectorAll('.exec-project-row').forEach(row => {
        row.classList.remove('hidden');
      });
      // Expand all projects (show their epics)
      document.querySelectorAll('.exec-project-row .toggle-icon-small').forEach(icon => {
        icon.textContent = '▼';
      });
      // Show all epic rows
      document.querySelectorAll('.exec-epic-row').forEach(row => {
        row.classList.remove('hidden');
      });
      toggleLink.textContent = 'Collapse All';
    } else {
      // Collapse all programs
      document.querySelectorAll('.exec-program-header-row .exec-chevron').forEach(chevron => {
        chevron.classList.add('collapsed');
      });
      // Hide all project rows
      document.querySelectorAll('.exec-project-row').forEach(row => {
        row.classList.add('hidden');
      });
      // Collapse all projects (reset toggle icons)
      document.querySelectorAll('.exec-project-row .toggle-icon-small').forEach(icon => {
        icon.textContent = '▶';
      });
      // Hide all epic rows
      document.querySelectorAll('.exec-epic-row').forEach(row => {
        row.classList.add('hidden');
      });
      toggleLink.textContent = 'Expand All';
    }
  };
}

// Toggle program expand/collapse - shows/hides PROJECT rows
function toggleProgramCollapse(programId) {
  const headerRow = document.querySelector(`tr.exec-program-header-row[data-program-id="${programId}"]`);
  const chevron = headerRow.querySelector('.exec-chevron');
  const projectRows = document.querySelectorAll(`tr.exec-project-row[data-program-id="${programId}"]`);

  const isCollapsed = chevron.classList.contains('collapsed');

  if (isCollapsed) {
    chevron.classList.remove('collapsed');
    projectRows.forEach(row => row.classList.remove('hidden'));
  } else {
    chevron.classList.add('collapsed');
    projectRows.forEach(row => {
      row.classList.add('hidden');
      // Also collapse all epics under this project
      const projectId = row.dataset.projectId;
      if (projectId) {
        const epicRows = document.querySelectorAll(`tr.exec-epic-row[data-project-id="${projectId}"]`);
        epicRows.forEach(epicRow => epicRow.classList.add('hidden'));
        const toggleIcon = row.querySelector('.toggle-icon-small');
        if (toggleIcon) toggleIcon.textContent = '▶';
      }
    });
  }
}

// Toggle project expand/collapse - shows/hides EPIC rows under a project
function toggleProjectCollapse(projectId) {
  const projectRow = document.querySelector(`tr.exec-project-row[data-project-id="${projectId}"]`);
  const toggleIcon = projectRow.querySelector('.toggle-icon-small');
  const epicRows = document.querySelectorAll(`tr.exec-epic-row[data-project-id="${projectId}"]`);

  const isCollapsed = toggleIcon.textContent === '▶';

  if (isCollapsed) {
    toggleIcon.textContent = '▼';
    epicRows.forEach(row => row.classList.remove('hidden'));
  } else {
    toggleIcon.textContent = '▶';
    epicRows.forEach(row => row.classList.add('hidden'));
  }
}

// Group data by program
function groupByProgram(data) {
  const groups = {};

  data.forEach(item => {
    const programId = item.program_id || 'unknown';
    if (!groups[programId]) {
      groups[programId] = [];
    }
    groups[programId].push(item);
  });

  return groups;
}

// Sort execution data
function sortExecutionData(data) {
  return [...data].sort((a, b) => {
    let aVal, bVal;

    switch (executionSortColumn) {
      case 'program':
        const aProg = (window.kanbanData.programs || []).find(r => r.id === a.program_id);
        const bProg = (window.kanbanData.programs || []).find(r => r.id === b.program_id);
        aVal = aProg ? aProg.name : '';
        bVal = bProg ? bProg.name : '';
        break;
      case 'epic':
        aVal = a.name || '';
        bVal = b.name || '';
        break;
      case 'team':
        aVal = a.team || '';
        bVal = b.team || '';
        break;
      case 'owner':
        aVal = a.pm || '';
        bVal = b.pm || '';
        break;
      case 'sprint':
        aVal = a.release || a.sprint || '';
        bVal = b.release || b.sprint || '';
        break;
      case 'progress':
        aVal = a.progress || 0;
        bVal = b.progress || 0;
        break;
      case 'health':
        const healthOrder = { 'Off Track': 0, 'At Risk': 1, 'Watch': 2, 'On Track': 3, 'Completed': 4 };
        aVal = healthOrder[a.health] !== undefined ? healthOrder[a.health] : 999;
        bVal = healthOrder[b.health] !== undefined ? healthOrder[b.health] : 999;
        break;
      case 'updated':
        aVal = new Date(a.last_updated || a.updated_at || 0).getTime();
        bVal = new Date(b.last_updated || b.updated_at || 0).getTime();
        break;
      default:
        return 0;
    }

    if (typeof aVal === 'number') {
      return executionSortDirection === 'asc' ? aVal - bVal : bVal - aVal;
    } else {
      const comparison = aVal.localeCompare(bVal);
      return executionSortDirection === 'asc' ? comparison : -comparison;
    }
  });
}

// Sort table by column
function sortExecutionTable(column) {
  if (executionSortColumn === column) {
    executionSortDirection = executionSortDirection === 'asc' ? 'desc' : 'asc';
  } else {
    executionSortColumn = column;
    executionSortDirection = 'asc';
  }

  renderExecutionTable();
}

// Update sort indicators
function updateSortIndicators() {
  document.querySelectorAll('.exec-th').forEach(th => {
    th.classList.remove('sort-asc', 'sort-desc');
  });

  const activeHeader = document.querySelector(`.exec-th-${executionSortColumn}`);
  if (activeHeader) {
    activeHeader.classList.add(`sort-${executionSortDirection}`);
  }
}

// Clear filters
function clearExecutionFilters() {
  document.getElementById('exec-filter-portfolio').value = '';
  document.getElementById('exec-filter-program').value = '';
  document.getElementById('exec-filter-health').value = '';
  document.getElementById('exec-filter-status').value = '';
  document.getElementById('exec-filter-team').value = '';
  document.getElementById('exec-filter-pm').value = '';
  document.getElementById('exec-filter-release').value = '';

  renderExecutionSummaryCards();
  renderExecutionKPIs();
  renderExecutionTable();
}

// Helper functions
function getTierColor(tier) {
  switch (tier) {
    case 1: return '#ef4444';
    case 2: return '#f97316';
    case 3: return '#22c55e';
    default: return '#9ca3af';
  }
}

function getHealthColor(health) {
  switch (health) {
    case 'On Track': return '#22c55e';
    case 'At Risk':
    case 'Watch': return '#f59e0b';
    case 'Off Track':
    case 'Blocked': return '#ef4444';
    case 'Completed': return '#3b82f6';
    case 'Not Started': return '#9ca3af';
    default: return '#9ca3af';
  }
}

function getHealthClass(health) {
  switch (health) {
    case 'On Track': return 'on-track';
    case 'At Risk': return 'watch';
    case 'Off Track': return 'blocked';
    case 'Completed': return 'completed';
    default: return 'on-track';
  }
}

function formatRelativeDate(dateStr) {
  // NaN guard — handle null, undefined, or invalid dates
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '—';

  const now = new Date();
  const diffMs = now - date;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffWeeks = Math.floor(diffDays / 7);
  const diffMonths = Math.floor(diffDays / 30);
  const diffYears = Math.floor(diffDays / 365);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffWeeks === 1) return '1 week ago';
  if (diffWeeks < 4) return `${diffWeeks} weeks ago`;
  if (diffMonths === 1) return '1 month ago';
  if (diffMonths < 12) return `${diffMonths} months ago`;
  if (diffYears === 1) return '1 year ago';
  return `${diffYears} years ago`;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Add filter change listeners
document.addEventListener('DOMContentLoaded', () => {
  // Portfolio filter handled in populateExecutionFilters()

  // Program filter change handler
  const programSelect = document.getElementById('exec-filter-program');
  if (programSelect) {
    programSelect.addEventListener('change', () => {
      renderExecutionSummaryCards();
      renderExecutionKPIs();
      renderExecutionTable();
    });
  }

  // Other filter change handlers (don't affect summary cards, only KPIs and table)
  ['exec-filter-health', 'exec-filter-status', 'exec-filter-team', 'exec-filter-pm', 'exec-filter-release'].forEach(id => {
    const select = document.getElementById(id);
    if (select) {
      select.addEventListener('change', () => {
        renderExecutionKPIs();
        renderExecutionTable();
      });
    }
  });
});

// Export for tab switching
window.loadExecutionData = loadExecutionData;
