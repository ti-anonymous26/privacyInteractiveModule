const META_COLUMNS = 17;

const state = {
  rows: [],
  headers: [],
  numericColumns: new Set(),
  chart: null,
};

const els = {
  fileInput: document.getElementById('fileInput'),
  loadSample: document.getElementById('loadSample'),
  questionColumn: document.getElementById('questionColumn'),
  categoryColumn: document.getElementById('categoryColumn'),
  categoryValues: document.getElementById('categoryValues'),
  analysisType: document.getElementById('analysisType'),
  chartStyle: document.getElementById('chartStyle'),
  refresh: document.getElementById('refresh'),
  status: document.getElementById('status'),
  stats: document.getElementById('stats'),
  tableWrapper: document.getElementById('tableWrapper'),
  chartCanvas: document.getElementById('chart'),
};

const sampleCSV = `participant_id,age,gender,location,group,score,response_time,category
P01,24,Female,New York,Control,78,320,General
P02,31,Male,Boston,Control,82,280,General
P03,29,Non-binary,Chicago,Treatment,91,260,Advanced
P04,22,Female,Austin,Treatment,74,340,General
P05,44,Male,Seattle,Control,68,410,General
P06,35,Female,Denver,Treatment,88,290,Advanced
P07,27,Male,San Diego,Treatment,95,240,Advanced
P08,30,Female,New York,Control,80,300,General
P09,26,Female,Boston,Control,77,330,General
P10,33,Male,Chicago,Treatment,90,255,Advanced
P11,41,Female,Austin,Control,72,360,General
P12,23,Male,Seattle,Treatment,85,275,Advanced`;

function setStatus(message) {
  els.status.textContent = message;
}

function parseCSVRows(text) {
  const rows = [];
  let row = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ',') {
      row.push(current);
      current = '';
      continue;
    }
    if (char === '\n') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
      continue;
    }
    if (char === '\r') {
      if (text[i + 1] === '\n') continue;
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
      continue;
    }
    current += char;
  }

  if (current.length || row.length) {
    row.push(current);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
}

function cleanHeader(value, idx) {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  return cleaned || `Column ${idx + 1}`;
}

function ensureUniqueHeaders(headers) {
  const seen = new Map();
  return headers.map((h) => {
    const count = seen.get(h) || 0;
    seen.set(h, count + 1);
    if (count === 0) return h;
    return `${h} (${count + 1})`;
  });
}

function parseCSV(text) {
  const rows = parseCSVRows(text);
  if (!rows.length) return { headers: [], rows: [], skippedColumns: 0 };

  let headerIndex = 0;
  let dataStartIndex = 1;

  if (rows.length >= 3) {
    const importRow = rows[2];
    const importCells = importRow.filter((cell) => String(cell || '').trim() !== '');
    const looksLikeImport = importCells.length && importCells.every((cell) => String(cell).trim().startsWith('{'));
    if (looksLikeImport) {
      headerIndex = 1;
      dataStartIndex = 3;
    }
  }

  const rawHeaders = rows[headerIndex].map((cell, idx) => cleanHeader(cell, idx));
  const normalized = rawHeaders
    .slice(0, META_COLUMNS)
    .map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const qualtricsHints = ['startdate', 'enddate', 'status', 'ipaddress'];
  const looksLikeQualtrics = qualtricsHints.every((hint) => normalized.some((h) => h.includes(hint)));
  const shouldSkipMeta = rawHeaders.length > META_COLUMNS && looksLikeQualtrics;
  const offset = shouldSkipMeta ? META_COLUMNS : 0;
  const trimmedHeaders = rawHeaders.slice(offset).map((cell, idx) => cleanHeader(cell, idx));
  const headers = ensureUniqueHeaders(trimmedHeaders);

  const dataRows = rows.slice(dataStartIndex).map((row) => {
    const slice = row.slice(offset, offset + headers.length);
    while (slice.length < headers.length) slice.push('');
    return slice;
  });

  const objects = dataRows.map((cells) => {
    const obj = {};
    headers.forEach((h, idx) => {
      const cell = cells[idx] ?? '';
      const trimmed = String(cell).trim();
      const numeric = trimmed !== '' && !Number.isNaN(Number(trimmed));
      obj[h] = numeric ? Number(trimmed) : trimmed;
    });
    return obj;
  }).filter((row) => Object.values(row).some((value) => String(value || '').trim() !== ''));

  return { headers, rows: objects, skippedColumns: offset };
}

function inferNumericColumns(rows) {
  const numeric = new Set();
  if (!rows.length) return numeric;
  const keys = Object.keys(rows[0]);
  keys.forEach((key) => {
    const values = rows.map((r) => r[key]);
    const numericCount = values.filter((v) => typeof v === 'number' && !Number.isNaN(v)).length;
    if (numericCount >= values.length * 0.6) {
      numeric.add(key);
    }
  });
  return numeric;
}

function initUI(headers) {
  els.questionColumn.innerHTML = '';
  headers.forEach((h) => {
    const option = document.createElement('option');
    option.value = h;
    option.textContent = h;
    els.questionColumn.appendChild(option);
  });
  if (!headers.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No question columns detected';
    els.questionColumn.appendChild(opt);
  }

  els.categoryColumn.innerHTML = '';
  const none = document.createElement('option');
  none.value = '';
  none.textContent = 'No filter';
  els.categoryColumn.appendChild(none);
  headers.forEach((h) => {
    const option = document.createElement('option');
    option.value = h;
    option.textContent = h;
    els.categoryColumn.appendChild(option);
  });

  const questionDefault = preferredQuestionColumn(headers);
  if (questionDefault) els.questionColumn.value = questionDefault;

  const filterDefault = preferredFilterColumn(headers);
  if (filterDefault) els.categoryColumn.value = filterDefault;

  populateCategoryValues(els.categoryColumn.value);
}

function populateCategoryValues(column) {
  els.categoryValues.innerHTML = '';
  if (!column) {
    els.categoryValues.disabled = true;
    return;
  }
  els.categoryValues.disabled = false;
  const unique = Array.from(new Set(state.rows.map((r) => (r[column] ?? 'Unknown')))).sort();
  unique.forEach((val) => {
    const option = document.createElement('option');
    option.value = val;
    option.textContent = val;
    option.selected = true;
    els.categoryValues.appendChild(option);
  });
}

function getSelectedValues(selectEl) {
  return Array.from(selectEl.selectedOptions).map((o) => o.value);
}

function filterRows() {
  const column = els.categoryColumn.value;
  const values = getSelectedValues(els.categoryValues);
  if (!column || !values.length) return state.rows;
  return state.rows.filter((r) => values.includes(String(r[column] ?? '')));
}

function mean(numbers) {
  if (!numbers.length) return 0;
  return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
}

function median(numbers) {
  if (!numbers.length) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function renderStats(rows) {
  const question = els.questionColumn.value;
  const answeredRows = question
    ? rows.filter((r) => String(r[question] || '').trim() !== '').length
    : 0;
  const missing = question ? rows.length - answeredRows : rows.length;
  const stats = [
    { label: 'Responses', value: rows.length },
    { label: 'Answered', value: answeredRows },
    { label: 'Missing', value: missing },
  ];

  if (question && state.numericColumns.has(question)) {
    const numericValues = rows
      .map((r) => r[question])
      .filter((v) => typeof v === 'number' && !Number.isNaN(v));
    if (numericValues.length) {
      stats.push({ label: 'Average', value: mean(numericValues).toFixed(2) });
      stats.push({ label: 'Median', value: median(numericValues).toFixed(2) });
    }
  }

  els.stats.innerHTML = stats.map((s) => `
    <div class="stat">
      <div class="label">${s.label}</div>
      <div class="value">${s.value}</div>
    </div>
  `).join('');
}

function preferredQuestionColumn(headers) {
  const lowered = headers.map((h) => h.toLowerCase());
  const skip = ['id', 'email', 'name'];
  const first = headers.find((h, idx) => !skip.some((s) => lowered[idx].includes(s)));
  return first || headers[0] || '';
}

function preferredFilterColumn(headers) {
  const priorities = ['age', 'region', 'gender', 'location', 'group'];
  for (const keyword of priorities) {
    const match = headers.find((h) => h.toLowerCase().includes(keyword));
    if (match) return match;
  }
  return '';
}

function expandAnswers(value) {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned.split(/,(?=\s*[A-Z])/).map((part) => part.trim()).filter(Boolean);
  return parts.length ? parts : [cleaned];
}

function countAnswers(rows, column) {
  const counts = {};
  rows.forEach((r) => {
    const answers = expandAnswers(r[column]);
    answers.forEach((answer) => {
      counts[answer] = (counts[answer] || 0) + 1;
    });
  });
  return counts;
}

function renderChart(rows) {
  const ctx = els.chartCanvas.getContext('2d');
  const style = els.chartStyle.value;
  const labels = [];
  const data = [];

  const question = els.questionColumn.value;
  if (!question) {
    setStatus('Select a question column to analyze.');
    return;
  }
  const grouped = countAnswers(rows, question);
  const entries = Object.entries(grouped).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    setStatus('No responses available for this question.');
    return;
  }
  entries.forEach(([label, value]) => {
    labels.push(label);
    data.push(value);
  });
  setStatus(`Response distribution for ${question}`);

  const palette = labels.map((_, idx) =>
    `hsl(${(idx * 46) % 360}deg 72% 68%)`
  );

  if (state.chart) state.chart.destroy();
  state.chart = new Chart(ctx, {
    type: style,
    data: {
      labels,
      datasets: [{
        label: question,
        data,
        backgroundColor: palette,
        borderColor: palette,
        tension: 0.35,
      }],
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: style !== 'bar' },
      },
      scales: style === 'pie' ? {} : {
        y: { beginAtZero: true, ticks: { precision: 0 } },
      },
    },
  });
}

function renderTable(rows) {
  if (!rows.length) {
    els.tableWrapper.innerHTML = '<p class="micro">No rows to display.</p>';
    return;
  }
  const headers = state.headers.length ? state.headers : Object.keys(rows[0]);
  const limited = rows.slice(0, 40);
  const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>`;
  const tbody = limited.map((row) => `<tr>${headers.map((h) => `<td>${row[h]}</td>`).join('')}</tr>`).join('');
  els.tableWrapper.innerHTML = `<table>${thead}<tbody>${tbody}</tbody></table>`;
}

function runAnalysis() {
  const filtered = filterRows();
  if (!filtered.length) {
    setStatus('No data after filtering. Check your filter selections.');
    els.stats.innerHTML = '';
    els.tableWrapper.innerHTML = '';
    if (state.chart) state.chart.destroy();
    return;
  }
  renderStats(filtered);
  if (els.analysisType.value === 'table') {
    if (state.chart) state.chart.destroy();
    renderTable(filtered);
    setStatus(`Showing ${Math.min(filtered.length, 40)} rows (of ${filtered.length}).`);
  } else {
    renderChart(filtered);
    renderTable([]);
  }
}

function loadRows(text) {
  const { headers, rows, skippedColumns } = parseCSV(text);
  if (!headers.length || !rows.length) {
    setStatus('Could not read CSV. Ensure there is a header row and data.');
    return;
  }
  state.rows = rows;
  state.headers = headers;
  state.numericColumns = inferNumericColumns(rows);
  initUI(headers);
  const skipNote = skippedColumns ? ` (ignored first ${skippedColumns} metadata columns)` : '';
  setStatus(`Loaded ${rows.length} rows with ${headers.length} columns${skipNote}.`);
  runAnalysis();
}

els.fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => loadRows(evt.target.result);
  reader.readAsText(file);
});

els.loadSample.addEventListener('click', async () => {
  try {
    const res = await fetch('data/sample.csv');
    if (!res.ok) {
      throw new Error(`Failed to load sample (${res.status})`);
    }
    const text = await res.text();
    loadRows(text);
  } catch (err) {
    setStatus('Could not load sample CSV. Run a local server and try again.');
    console.error(err);
  }
});
els.categoryColumn.addEventListener('change', (e) => {
  populateCategoryValues(e.target.value);
});
els.questionColumn.addEventListener('change', runAnalysis);
els.refresh.addEventListener('click', runAnalysis);
els.analysisType.addEventListener('change', runAnalysis);
els.categoryValues.addEventListener('change', () => setStatus('Filter updated. Run analysis to refresh chart.'));
els.chartStyle.addEventListener('change', runAnalysis);

// Boot with sample data for quick demo
loadRows(sampleCSV);
