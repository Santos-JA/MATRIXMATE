(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const F = window.MatrixMateFrac;
  const MAX = 8;
  const STORAGE_KEY = 'matrixmate-matrix-ops-history-v2';
  const LEGACY_KEY = 'matrixmate-calculation-history-v1';

  let history = loadHistory();
  let displayMode = 'fraction';

  const clamp = n => Math.max(1, Math.min(MAX, Number.parseInt(n, 10) || 2));
  const fmt = q => F.formatDisplay(q, displayMode);
  const fmtParen = q => F.formatParen(q, displayMode);

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function serializeFrac(q) {
    return { n: q.n.toString(), d: q.d.toString() };
  }

  function deserializeFrac(obj) {
    if (!obj) return F.ZERO;
    if (typeof obj === 'object' && 'n' in obj && 'd' in obj) {
      return F.normalize(BigInt(obj.n), BigInt(obj.d));
    }
    return F.fromNumber(obj);
  }

  function serializeMatrix(M) {
    return M.map(row => row.map(serializeFrac));
  }

  function deserializeMatrix(M) {
    if (!Array.isArray(M)) return null;
    return M.map(row => row.map(deserializeFrac));
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const hasCurrentHistory = raw !== null;
      let parsed = raw ? JSON.parse(raw) : [];
      // Migrate legacy history only when the current history key does not exist.
      // An intentionally cleared current history is stored as [], and must stay empty.
      if (!hasCurrentHistory) {
        const legacy = localStorage.getItem(LEGACY_KEY);
        if (legacy) {
          const oldList = JSON.parse(legacy);
          if (Array.isArray(oldList) && oldList.length) {
            parsed = oldList.map(item => ({
              id: item.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7)),
              time: item.time || Date.now(),
              op: item.op || 'add',
              expression: item.expression || 'Matrix Operation',
              symbol: item.symbol || '=',
              k: item.k !== undefined && item.k !== null ? serializeFrac(F.fromNumber(item.k)) : null,
              left: deserializeMatrix(item.left),
              right: deserializeMatrix(item.right),
              answer: deserializeMatrix(item.answer)
            }));
          }
        }
      }
      return parsed.map(item => ({
        ...item,
        k: item.k ? deserializeFrac(item.k) : null,
        left: deserializeMatrix(item.left),
        right: deserializeMatrix(item.right),
        answer: deserializeMatrix(item.answer)
      }));
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      const serializable = history.map(item => ({
        id: item.id,
        time: item.time,
        op: item.op,
        expression: item.expression,
        symbol: item.symbol,
        k: item.k ? serializeFrac(item.k) : null,
        left: item.left ? serializeMatrix(item.left) : null,
        right: item.right ? serializeMatrix(item.right) : null,
        answer: item.answer ? serializeMatrix(item.answer) : null
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch {}
  }

  function dimensions(prefix) {
    const r = $(prefix + 'Rows');
    const c = $(prefix + 'Cols');
    const rows = Number(r.value);
    const cols = Number(c.value);
    if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1 || rows > MAX || cols > MAX) {
      throw new Error(`Matrix ${prefix.toUpperCase()} dimensions must be whole numbers from 1 to ${MAX}.`);
    }
    return { rows, cols };
  }

  function readValues(id) {
    const out = [];
    $(id).querySelectorAll('input').forEach(el => {
      const r = +el.dataset.row;
      const c = +el.dataset.col;
      out[r] ??= [];
      out[r][c] = el.value;
    });
    return out;
  }

  function makeGrid(id, rows, cols, old = []) {
    const grid = $(id);
    grid.innerHTML = '';
    grid.style.setProperty('--matrix-rows', rows);
    grid.style.setProperty('--matrix-cols', cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.className = 'matrix-cell';
        input.placeholder = '0';
        input.value = old?.[r]?.[c] ?? '';
        input.dataset.row = r;
        input.dataset.col = c;
        input.setAttribute('aria-label', `Row ${r + 1}, column ${c + 1}`);
        grid.append(input);
      }
    }
  }

  function renderGrid(prefix) {
    const id = prefix === 'a' ? 'matrixAGrid' : 'matrixBGrid';
    const label = prefix === 'a' ? 'matrixADimension' : 'matrixBDimension';
    const old = readValues(id);
    const d = dimensions(prefix);
    makeGrid(id, d.rows, d.cols, old);
    $(label).textContent = `${d.rows} × ${d.cols}`;
  }

  function readMatrix(id, d, name) {
    const result = Array.from({ length: d.rows }, () => Array(d.cols).fill(F.ZERO));
    for (const el of $(id).querySelectorAll('input')) {
      const raw = el.value.trim();
      if (!raw) {
        el.focus();
        throw new Error(`${name}: Please enter a number or fraction (such as 2, -3, or 1/2) in row ${+el.dataset.row + 1}, column ${+el.dataset.col + 1}.`);
      }
      try {
        result[+el.dataset.row][+el.dataset.col] = F.fromString(raw);
      } catch {
        el.focus();
        throw new Error(`${name}: Invalid value "${raw}" at row ${+el.dataset.row + 1}, column ${+el.dataset.col + 1}.`);
      }
    }
    return result;
  }

  function matrixHTML(M) {
    if (!M || !M.length || !M[0].length) return '';
    return `<div class="formatted-matrix" style="--matrix-cols:${M[0].length};--matrix-rows:${M.length}"><span class="matrix-bracket open-bracket"></span><div class="formatted-matrix-grid">${M.flat().map(v => `<span>${esc(fmt(v))}</span>`).join('')}</div><span class="matrix-bracket close-bracket"></span></div>`;
  }

  const addMatrices = (A, B, sub = false) =>
    A.map((row, r) => row.map((v, c) => (sub ? F.sub(v, B[r][c]) : F.add(v, B[r][c]))));

  const multiplyMatrices = (A, B) =>
    A.map(row => B[0].map((_, c) =>
      row.reduce((sum, v, k) => F.add(sum, F.mul(v, B[k][c])), F.ZERO)
    ));

  const transposeMatrix = A =>
    A[0].map((_, c) => A.map(row => row[c]));

  const scaleMatrix = (A, k) =>
    A.map(row => row.map(v => F.mul(v, k)));

  function fractionCombineHint(a, b, isSub, res) {
    if (displayMode !== 'fraction') return '';
    if (a.d === 1n && b.d === 1n) return '';
    if (a.d === b.d) {
      const op = isSub ? '−' : '+';
      return ` → (${a.n} ${op} ${b.n})/${a.d} = ${fmt(res)}`;
    }
    const commonD = a.d * b.d;
    const numA = a.n * b.d;
    const numB = b.n * a.d;
    const op = isSub ? '−' : '+';
    return ` → (${numA} ${op} ${numB})/${commonD} = ${fmt(res)}`;
  }

  function detailedSteps(op, A, B, R, k) {
    const blocks = [];
    if (op === 'add' || op === 'subtract') {
      const opWord = op === 'add' ? 'add' : 'subtract';
      const opSign = op === 'add' ? '+' : '−';
      blocks.push(`<p>Since both matrices have the same size (${A.length} × ${A[0].length}), we ${opWord} the numbers in matching positions using C[i,j] = A[i,j] ${opSign} B[i,j]:</p>`);
      for (let r = 0; r < A.length; r++) {
        for (let c = 0; c < A[0].length; c++) {
          const leftExpr = op === 'subtract'
            ? `${fmt(A[r][c])} − ${fmtParen(B[r][c])}`
            : `${fmt(A[r][c])} + ${fmtParen(B[r][c])}`;
          const hint = fractionCombineHint(A[r][c], B[r][c], op === 'subtract', R[r][c]);
          blocks.push(`<div class="work-line"><b>C[${r + 1},${c + 1}]</b><span>${esc(leftExpr)}${esc(hint)} = <strong>${esc(fmt(R[r][c]))}</strong></span></div>`);
        }
      }
      blocks.push(`<p>Putting each computed value into its matching row and column gives the ${R.length} × ${R[0].length} result matrix:</p><div class="answer-step-matrix">${matrixHTML(R)}</div>`);
    } else if (op === 'multiply') {
      blocks.push(`<p>Because Matrix A is ${A.length} × ${A[0].length} and Matrix B is ${B.length} × ${B[0].length}, the columns of A match the rows of B (${A[0].length} = ${B.length}), so the product matrix C has size ${R.length} × ${R[0].length}. For each position C[i,j], we multiply row i of A by column j of B and add the products:</p>`);
      for (let r = 0; r < R.length; r++) {
        for (let c = 0; c < R[0].length; c++) {
          const terms = A[r].map((v, idx) => `${fmtParen(v)} × ${fmtParen(B[idx][c])}`);
          const products = A[r].map((v, idx) => fmt(F.mul(v, B[idx][c])));
          const midStep = products.length > 1 ? ` = ${products.join(' + ')}` : '';
          blocks.push(`<div class="work-line"><b>C[${r + 1},${c + 1}]</b><span>${esc(terms.join(' + '))}${esc(midStep)} = <strong>${esc(fmt(R[r][c]))}</strong></span></div>`);
        }
      }
      blocks.push(`<p>Placing all dot products into a ${R.length} × ${R[0].length} grid gives the product matrix:</p><div class="answer-step-matrix">${matrixHTML(R)}</div>`);
    } else if (op.startsWith('transpose')) {
      const label = op === 'transposeA' ? 'A' : 'B';
      blocks.push(`<p>To find the transpose ${label}ᵀ, we turn each row of Matrix ${label} into a column so that ${label}ᵀ[i,j] = ${label}[j,i]. This changes the size from ${A.length} × ${A[0].length} to ${R.length} × ${R[0].length}:</p><div class="transpose-steps">${matrixHTML(A)} <span>→</span> ${matrixHTML(R)}</div>`);
    } else {
      const label = op === 'scalarA' ? 'A' : 'B';
      blocks.push(`<p>To multiply Matrix ${label} by the scalar k = <strong>${esc(fmt(k))}</strong>, we multiply every entry in the ${A.length} × ${A[0].length} matrix by k using C[i,j] = k × ${label}[i,j]:</p>`);
      for (let r = 0; r < A.length; r++) {
        for (let c = 0; c < A[0].length; c++) {
          blocks.push(`<div class="work-line"><b>C[${r + 1},${c + 1}]</b><span>${esc(fmtParen(k))} × ${esc(fmtParen(A[r][c]))} = <strong>${esc(fmt(R[r][c]))}</strong></span></div>`);
        }
      }
      blocks.push(`<p>Writing all scaled entries back into the ${R.length} × ${R[0].length} grid gives:</p><div class="answer-step-matrix">${matrixHTML(R)}</div>`);
    }
    return blocks.join('');
  }

  function renderHistory() {
    const host = $('calculationHistory');
    if (!history.length) {
      host.innerHTML = '<div class="history-empty">Your calculations will appear here.</div>';
      return;
    }
    host.innerHTML = history.map(item => {
      const steps = detailedSteps(item.op || 'add', item.left, item.right, item.answer, item.k);
      const exprLabel = item.op && item.op.startsWith('scalar') && item.k
        ? `${fmt(item.k)} × Matrix ${item.op.endsWith('A') ? 'A' : 'B'}`
        : item.expression;
      return `<article class="history-card" data-id="${esc(item.id)}">
        <div class="history-card-head">
          <div>
            <span class="history-operation">${esc(exprLabel)}</span>
            <span class="history-time">${esc(new Date(item.time).toLocaleString())}</span>
          </div>
          <button class="delete-history" data-delete="${esc(item.id)}" aria-label="Delete calculation">×</button>
        </div>
        <div class="history-equation">
          ${item.left ? matrixHTML(item.left) : ''}
          <span class="history-symbol">${esc(item.symbol || '=')}</span>
          ${item.right ? matrixHTML(item.right) : ''}
          <span class="history-symbol">=</span>
          ${matrixHTML(item.answer)}
        </div>
        <div class="history-actions">
          <button type="button" data-insert="A" data-id="${esc(item.id)}">Insert in A</button>
          <button type="button" data-insert="B" data-id="${esc(item.id)}">Insert in B</button>
        </div>
        <details class="solution-details">
          <summary>Step-by-step solution</summary>
          <div class="solution-content">${steps}</div>
        </details>
      </article>`;
    }).join('');
  }

  function showError(message) {
    const box = $('matrixError');
    box.textContent = message;
    box.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function calculate() {
    $('matrixError').hidden = true;
    try {
      const op = $('matrixOperation').value;
      const da = dimensions('a');
      const db = dimensions('b');
      const needsA = !['transposeB', 'scalarB'].includes(op);
      const needsB = !['transposeA', 'scalarA'].includes(op);
      const A = needsA ? readMatrix('matrixAGrid', da, 'Matrix A') : null;
      const B = needsB ? readMatrix('matrixBGrid', db, 'Matrix B') : null;

      let R, left = A, right = B, k = null, expr = '', symbol = '';
      if (op === 'add' || op === 'subtract') {
        if (da.rows !== db.rows || da.cols !== db.cols) {
          throw new Error(`Matrix ${op === 'add' ? 'addition' : 'subtraction'} requires equal dimensions. Matrix A is ${da.rows} × ${da.cols}, while Matrix B is ${db.rows} × ${db.cols}. Adjust the size of one matrix so both match.`);
        }
        R = addMatrices(A, B, op === 'subtract');
        expr = op === 'add' ? 'Matrix A + Matrix B' : 'Matrix A − Matrix B';
        symbol = op === 'add' ? '+' : '−';
      } else if (op === 'multiply') {
        if (da.cols !== db.rows) {
          throw new Error(`Matrix multiplication is not possible: Matrix A has ${da.cols} column(s), but Matrix B has ${db.rows} row(s). The number of columns in A must equal the number of rows in B.`);
        }
        R = multiplyMatrices(A, B);
        expr = 'Matrix A × Matrix B';
        symbol = '×';
      } else if (op === 'transposeA' || op === 'transposeB') {
        left = op === 'transposeA' ? A : B;
        right = null;
        R = transposeMatrix(left);
        expr = `Transpose of Matrix ${op === 'transposeA' ? 'A' : 'B'}`;
        symbol = 'ᵀ';
      } else if (op === 'scalarA' || op === 'scalarB') {
        const rawK = $('scalarValue').value.trim();
        if (!rawK) {
          $('scalarValue').focus();
          throw new Error('Enter a valid scalar number or fraction before calculating.');
        }
        try {
          k = F.fromString(rawK);
        } catch {
          $('scalarValue').focus();
          throw new Error(`Invalid scalar value "${rawK}".`);
        }
        left = op === 'scalarA' ? A : B;
        right = null;
        R = scaleMatrix(left, k);
        expr = `${fmt(k)} × Matrix ${op === 'scalarA' ? 'A' : 'B'}`;
        symbol = '×';
      } else {
        throw new Error('Please select a valid matrix operation.');
      }

      history.unshift({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        time: Date.now(),
        op,
        expression: expr,
        symbol,
        k,
        left,
        right,
        answer: R
      });
      saveHistory();
      renderHistory();
    } catch (e) {
      showError(e.message);
    }
  }

  function updateOperation() {
    const op = $('matrixOperation').value;
    const usesA = !['transposeB', 'scalarB'].includes(op);
    const usesB = !['transposeA', 'scalarA'].includes(op);
    $('matrixACard').classList.toggle('matrix-disabled', !usesA);
    $('matrixBCard').classList.toggle('matrix-disabled', !usesB);
    $('matrixAGrid').querySelectorAll('input').forEach(x => { x.disabled = !usesA; });
    $('matrixBGrid').querySelectorAll('input').forEach(x => { x.disabled = !usesB; });
    $('scalarField').hidden = !op.startsWith('scalar');
    $('matrixError').hidden = true;
  }

  function insertMatrix(target, M) {
    const prefix = target.toLowerCase();
    $(`${prefix}Rows`).value = M.length;
    $(`${prefix}Cols`).value = M[0].length;
    makeGrid(
      prefix === 'a' ? 'matrixAGrid' : 'matrixBGrid',
      M.length,
      M[0].length,
      M.map(row => row.map(v => F.format(v, 'fraction')))
    );
    $(`${prefix === 'a' ? 'matrixADimension' : 'matrixBDimension'}`).textContent = `${M.length} × ${M[0].length}`;
  }

  function clearMatrix(target) {
    const id = target === 'A' ? 'matrixAGrid' : 'matrixBGrid';
    $(id).querySelectorAll('input').forEach(input => { input.value = ''; });
    $('matrixError').hidden = true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderGrid('a');
    renderGrid('b');
    renderHistory();

    ['aRows', 'aCols'].forEach(id => $(id).addEventListener('change', () => {
      try { renderGrid('a'); $('matrixError').hidden = true; } catch (e) { showError(e.message); }
    }));
    ['bRows', 'bCols'].forEach(id => $(id).addEventListener('change', () => {
      try { renderGrid('b'); $('matrixError').hidden = true; } catch (e) { showError(e.message); }
    }));

    document.querySelectorAll('[data-size]').forEach(btn => btn.addEventListener('click', () => {
      const input = $(btn.dataset.size);
      input.value = clamp(+input.value + +btn.dataset.step);
      try { renderGrid(btn.dataset.size[0]); $('matrixError').hidden = true; } catch (e) { showError(e.message); }
    }));

    document.querySelectorAll('[data-clear-matrix]').forEach(btn => btn.addEventListener('click', () => clearMatrix(btn.dataset.clearMatrix)));
    $('matrixOperation').addEventListener('change', updateOperation);
    $('calculateMatrix').addEventListener('click', calculate);
    $('clearHistory').addEventListener('click', () => { history = []; saveHistory(); renderHistory(); });

    $('calculationHistory').addEventListener('click', e => {
      const del = e.target.closest('[data-delete]');
      if (del) {
        history = history.filter(x => x.id !== del.dataset.delete);
        saveHistory();
        renderHistory();
        return;
      }
      const ins = e.target.closest('[data-insert]');
      if (ins) {
        const item = history.find(x => x.id === ins.dataset.id);
        if (item && item.answer) insertMatrix(ins.dataset.insert, item.answer);
      }
    });

    document.addEventListener('matrixmate:display-mode', e => {
      displayMode = e.detail?.mode === 'decimal' ? 'decimal' : 'fraction';
      renderHistory();
    });

    updateOperation();
  });
})();
