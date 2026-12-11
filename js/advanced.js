(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const F = window.MatrixMateFrac;
  const MAX = 8;

  let displayMode = 'fraction';
  const fmt = q => F.formatDisplay(q, displayMode);
  const fmtSigned = q => F.formatSigned(q, displayMode);
  const fmtParen = q => F.formatParen(q, displayMode);
  const clone = M => M.map(r => r.map(v => F.fromNumber(v)));

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function key(name) {
    return 'matrixmate-' + name + '-history-v3';
  }

  function load(name) {
    try {
      const raw = localStorage.getItem(key(name));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function save(name, h) {
    try {
      localStorage.setItem(key(name), JSON.stringify(h));
    } catch {}
  }

  function serQ(q) {
    return { n: q.n.toString(), d: q.d.toString() };
  }

  function deserQ(obj) {
    if (!obj) return F.ZERO;
    if (typeof obj === 'object' && 'n' in obj && 'd' in obj) {
      return F.normalize(BigInt(obj.n), BigInt(obj.d));
    }
    return F.fromNumber(obj);
  }

  function serM(M) {
    return M.map(r => r.map(serQ));
  }

  function deserM(M) {
    return M.map(r => r.map(deserQ));
  }

  function matrixHTML(M, aug = -1) {
    if (!M || !M.length || !M[0].length) return '';
    const cols = M[0].length;
    return `<div class="formatted-matrix" style="--matrix-cols:${cols};--matrix-rows:${M.length}"><span class="matrix-bracket open-bracket"></span><div class="formatted-matrix-grid">${M.map(row => row.map((v, c) => `<span class="matrix-entry-cell${c === aug ? ' aug-divider' : ''}">${esc(fmt(v))}</span>`).join('')).join('')}</div><span class="matrix-bracket close-bracket"></span></div>`;
  }

  function stepMatrix(label, M, aug = -1) {
    return `<div class="solution-math-step"><b>${esc(label)}</b><div class="answer-step-matrix">${matrixHTML(M, aug)}</div></div>`;
  }

  function readGrid(id, rows, cols) {
    const els = [...$(id).querySelectorAll('input')];
    if (els.length !== rows * cols) {
      throw new Error('The matrix dimensions changed unexpectedly. Please reset the matrix and try again.');
    }
    const M = Array.from({ length: rows }, () => Array(cols).fill(F.ZERO));
    for (const el of els) {
      const raw = el.value.trim();
      if (!raw) {
        el.focus();
        throw new Error(`Every cell must contain a number or fraction (such as 1, -2, or 3/4). Check row ${+el.dataset.row + 1}, column ${+el.dataset.col + 1}.`);
      }
      try {
        M[+el.dataset.row][+el.dataset.col] = F.fromString(raw);
      } catch {
        el.focus();
        throw new Error(`Invalid entry "${raw}" at row ${+el.dataset.row + 1}, column ${+el.dataset.col + 1}.`);
      }
    }
    return M;
  }

  function gridValues(id) {
    const out = [];
    $(id)?.querySelectorAll('input').forEach(el => {
      out[+el.dataset.row] ??= [];
      out[+el.dataset.row][+el.dataset.col] = el.value;
    });
    return out;
  }

  function drawGrid(id, r, c, old = []) {
    const host = $(id);
    host.innerHTML = '';
    host.style.setProperty('--matrix-cols', c);
    for (let i = 0; i < r; i++) {
      for (let j = 0; j < c; j++) {
        const input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.className = 'matrix-cell';
        input.placeholder = '0';
        input.value = old?.[i]?.[j] ?? '';
        input.dataset.row = i;
        input.dataset.col = j;
        input.setAttribute('aria-label', `Row ${i + 1}, column ${j + 1}`);
        host.append(input);
      }
    }
  }

  function bounded(id) {
    const n = Number($(id).value);
    if (!Number.isInteger(n) || n < 1 || n > MAX) {
      throw new Error(`Dimensions must be whole numbers from 1 to ${MAX}.`);
    }
    return n;
  }

  function renderEditor(kind) {
    let r, c, old;
    if (kind === 'det') {
      r = c = bounded('detN');
      old = gridValues('detGrid');
      $('detDim').textContent = `${r} × ${c}`;
      drawGrid('detGrid', r, c, old);
    }
    if (kind === 'elim') {
      r = bounded('elimRows');
      c = bounded('elimCols');
      old = gridValues('elimGrid');
      $('elimDim').textContent = `${r} × ${c}`;
      drawGrid('elimGrid', r, c, old);
    }
    if (kind === 'sys') {
      r = bounded('sysRows');
      c = bounded('sysVars') + 1;
      old = gridValues('sysGrid');
      $('sysDim').textContent = `${r} equations · ${c - 1} variables`;
      drawGrid('sysGrid', r, c, old);
    }
  }

  function showError(id, msg) {
    const el = $(id);
    el.textContent = msg;
    el.hidden = false;
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function clearError(id) {
    $(id).hidden = true;
  }

  // --- 1. DETERMINANTS & INVERSES ---
  function determinant(A) {
    const M = clone(A);
    const n = M.length;
    let swaps = 0;
    const steps = [];

    steps.push(`<p>We start with our ${n} × ${n} matrix A and reduce it to an upper-triangular matrix. Adding a multiple of one row to another keeps the determinant the same, while switching two rows changes its sign.</p>${stepMatrix('Original Matrix A', M)}`);

    for (let col = 0; col < n; col++) {
      let p = col;
      if (p === -1 || F.isZero(M[p][col])) {
        p = -1;
        for (let r = col + 1; r < n; r++) {
          if (!F.isZero(M[r][col])) {
            p = r;
            break;
          }
        }
      }
      if (p === -1 || F.isZero(M[p][col])) {
        steps.push(`<p>Column ${col + 1} has only zeros from row ${col + 1} downward, so we cannot get a nonzero pivot. This means the matrix is singular and <strong>det(A) = 0</strong>.</p>`);
        return { value: F.ZERO, steps };
      }
      if (p !== col) {
        [M[p], M[col]] = [M[col], M[p]];
        swaps++;
        steps.push(`<p><strong>Swap R${col + 1} ↔ R${p + 1}</strong>: we switch row ${col + 1} and row ${p + 1} so we have a nonzero pivot in column ${col + 1}. Because we swapped rows, the sign of the determinant flips (total swaps: ${swaps}).</p>${stepMatrix('Matrix after row swap', M)}`);
      }
      const pivot = M[col][col];
      for (let r = col + 1; r < n; r++) {
        if (F.isZero(M[r][col])) continue;
        const entryBefore = M[r][col];
        const factor = F.div(entryBefore, pivot);
        for (let c = col; c < n; c++) {
          M[r][c] = F.sub(M[r][c], F.mul(factor, M[col][c]));
        }
        steps.push(`<p><strong>R${r + 1} → R${r + 1} − ${esc(fmtParen(factor))}R${col + 1}</strong>: the entry ${esc(fmt(entryBefore))} divided by the pivot ${esc(fmt(pivot))} gives ${esc(fmt(factor))}. We subtract ${esc(fmtParen(factor))} times row ${col + 1} from row ${r + 1} to turn the entry below the pivot into 0.</p>${stepMatrix('Updated matrix', M)}`);
      }
    }

    const diag = M.map((row, i) => row[i]);
    let det = diag.reduce((acc, v) => F.mul(acc, v), F.ONE);
    if (swaps % 2 === 1) {
      det = F.neg(det);
    }

    const swapNote = swaps % 2 === 1
      ? `, then multiply by −1 because we made ${swaps} row swap(s)`
      : swaps > 0
        ? ` (sign stays positive because we made ${swaps} row swaps)`
        : '';
    steps.push(`<p>Since the matrix is now upper triangular, we multiply the numbers along the main diagonal${swapNote}: ${diag.map(v => esc(fmtParen(v))).join(' × ')}${swaps % 2 === 1 ? ' × (−1)' : ''} = <strong>${esc(fmt(det))}</strong>.</p>`);
    return { value: det, steps };
  }

  function inverse(A) {
    const n = A.length;
    const M = A.map((row, i) => row.concat(Array.from({ length: n }, (_, j) => (i === j ? F.ONE : F.ZERO))));
    const steps = [];

    steps.push(`<p>We attach the ${n} × ${n} identity matrix I<sub>${n}</sub> to the right of A to form [A | I<sub>${n}</sub>]. Next, we apply row operations until the left side becomes I<sub>${n}</sub>; whatever appears on the right side will be A<sup>−1</sup>.</p>${stepMatrix('Starting Augmented Matrix [A | I]', M, n)}`);

    for (let col = 0; col < n; col++) {
      let p = col;
      if (p === -1 || F.isZero(M[p][col])) {
        p = -1;
        for (let r = col + 1; r < n; r++) {
          if (!F.isZero(M[r][col])) {
            p = r;
            break;
          }
        }
      }
      if (p === -1 || F.isZero(M[p][col])) {
        steps.push(`<p>Column ${col + 1} has no nonzero pivot available, so the left side cannot be reduced to the identity matrix. Therefore, A is singular and <strong>A<sup>−1</sup> does not exist</strong>.</p>`);
        return { value: null, steps };
      }
      if (p !== col) {
        [M[p], M[col]] = [M[col], M[p]];
        steps.push(`<p><strong>Swap R${col + 1} ↔ R${p + 1}</strong>: we switch row ${col + 1} and row ${p + 1} so that position (${col + 1}, ${col + 1}) has a nonzero pivot.</p>${stepMatrix('Augmented matrix after row swap', M, n)}`);
      }
      const pivot = M[col][col];
      if (!F.isOne(pivot)) {
        for (let c = 0; c < 2 * n; c++) {
          M[col][c] = F.div(M[col][c], pivot);
        }
        steps.push(`<p><strong>R${col + 1} → R${col + 1} ÷ ${esc(fmtParen(pivot))}</strong>: we divide row ${col + 1} by ${esc(fmtParen(pivot))} so the pivot at (${col + 1}, ${col + 1}) becomes 1.</p>${stepMatrix('Augmented matrix after scaling pivot to 1', M, n)}`);
      }
      for (let r = 0; r < n; r++) {
        if (r === col || F.isZero(M[r][col])) continue;
        const factor = M[r][col];
        for (let c = 0; c < 2 * n; c++) {
          M[r][c] = F.sub(M[r][c], F.mul(factor, M[col][c]));
        }
        const posWord = r < col ? 'above' : 'below';
        steps.push(`<p><strong>R${r + 1} → R${r + 1} − ${esc(fmtParen(factor))}R${col + 1}</strong>: we subtract ${esc(fmtParen(factor))} times row ${col + 1} from row ${r + 1} to clear the entry ${posWord} the pivot in column ${col + 1}.</p>${stepMatrix(`Augmented matrix after clearing column ${col + 1}`, M, n)}`);
      }
    }

    const inv = M.map(row => row.slice(n));
    steps.push(`<p>The left side is now the identity matrix I<sub>${n}</sub>, so the right side gives our inverse matrix A<sup>−1</sup>:</p>${stepMatrix('Inverse Matrix A⁻¹', inv)}`);
    return { value: inv, steps };
  }

  // --- 2. GAUSSIAN & GAUSS-JORDAN MATRIX ROW-REDUCTION MODULE ---
  function reduceMatrix(input, reduced, augCol = -1) {
    const M = clone(input);
    const rows = M.length;
    const cols = M[0].length;
    const pivots = [];
    const steps = [];

    const introText = augCol > 0
      ? (reduced
        ? `We write the system as an augmented matrix and use Gauss-Jordan elimination to reach RREF. Each leading entry is 1, with zeros above and below it.`
        : `We write the system as an augmented matrix and use Gaussian elimination to reach REF. Each leading entry is 1, and entries below each leading 1 are changed to 0.`)
      : (reduced
        ? `We reduce the given matrix to Reduced Row Echelon Form (RREF). Each leading entry is 1, with zeros above and below it.`
        : `We reduce the given matrix to Row Echelon Form (REF). Each leading nonzero entry is 1, and entries below each leading 1 are 0.`);

    steps.push(`<p>${introText}</p>${stepMatrix(augCol > 0 ? 'Original Augmented Matrix' : 'Original Matrix', M, augCol)}`);

    let pivotRow = 0;
    let lead = 0;

    while (pivotRow < rows && lead < cols) {
      // Keep the current row if its entry is nonzero. Swap only when it is zero.
      if (F.isZero(M[pivotRow][lead])) {
        let replacement = -1;
        for (let i = pivotRow + 1; i < rows; i++) {
          if (!F.isZero(M[i][lead])) {
            replacement = i;
            break;
          }
        }
        if (replacement === -1) {
          lead++;
          continue;
        }
        [M[replacement], M[pivotRow]] = [M[pivotRow], M[replacement]];
        steps.push(`<p><strong>Interchange Rows ${pivotRow + 1} and ${replacement + 1}:</strong> The current entry is 0, so we move the first row below it with a nonzero entry into this position.</p>${stepMatrix('After row interchange', M, augCol)}`);
      }

      // REF and RREF both require each leading entry to be 1.
      const pivot = M[pivotRow][lead];
      if (!F.isOne(pivot)) {
        for (let c = 0; c < cols; c++) {
          M[pivotRow][c] = F.div(M[pivotRow][c], pivot);
        }
        steps.push(`<p><strong>Scale Row ${pivotRow + 1}:</strong> Divide every entry in Row ${pivotRow + 1} by ${esc(fmtParen(pivot))} so the leading entry becomes 1.</p><p><strong>R${pivotRow + 1} → (1/${esc(fmtParen(pivot))})R${pivotRow + 1}</strong></p>${stepMatrix('After scaling the row', M, augCol)}`);
      }

      const targets = reduced
        ? Array.from({ length: rows }, (_, i) => i).filter(i => i !== pivotRow)
        : Array.from({ length: rows - pivotRow - 1 }, (_, i) => pivotRow + i + 1);

      for (const i of targets) {
        const entry = M[i][lead];
        if (F.isZero(entry)) continue;

        for (let c = 0; c < cols; c++) {
          M[i][c] = F.sub(M[i][c], F.mul(entry, M[pivotRow][c]));
        }
        const direction = i < pivotRow ? 'above' : 'below';
        const purpose = reduced
          ? `Eliminate the entry ${direction} the leading 1 in column ${lead + 1}.`
          : `Eliminate the entry below the leading 1 in column ${lead + 1}.`;
        steps.push(`<p>${purpose}</p><p><strong>R${i + 1} → R${i + 1} − (${esc(fmt(entry))})R${pivotRow + 1}</strong></p>${stepMatrix('After the row operation', M, augCol)}`);
      }

      pivots.push(lead);
      pivotRow++;
      lead++;
    }

    const form = reduced ? 'Reduced Row Echelon Form (RREF)' : 'Row Echelon Form (REF)';
    const reason = reduced
      ? 'each leading entry is 1, each leading 1 is to the right of the one above it, and all other entries in each pivot column are 0'
      : 'each leading entry is 1, each leading 1 is to the right of the one above it, and all entries below each leading 1 are 0';

    if (augCol < 0) {
      const nonPivotCols = Array.from({ length: cols }, (_, i) => i).filter(i => !pivots.includes(i));
      const colSummary = pivots.length
        ? `Pivot columns: ${pivots.map(x => `Column ${x + 1}`).join(', ')}.${nonPivotCols.length ? ` Non-pivot columns: ${nonPivotCols.map(x => `Column ${x + 1}`).join(', ')}.` : ''}`
        : 'All entries are zero, so there are no pivot columns.';
      steps.push(`<p>The matrix is now in <strong>${esc(form)}</strong> because ${reason}. ${esc(colSummary)}</p>${stepMatrix(form, M, augCol)}`);
    } else {
      steps.push(`<p>The augmented matrix is now in <strong>${esc(form)}</strong> because ${reason}.</p>${stepMatrix(form, M, augCol)}`);
    }

    return { matrix: M, pivots, steps };
  }

  // --- 3. LINEAR SYSTEM SOLVER (Gaussian REF + Back-Substitution vs Gauss-Jordan RREF) ---
  function solveLinearSystem(A, numVars, isGaussJordan) {
    const numRows = A.length;
    const out = reduceMatrix(A, isGaussJordan, numVars);
    const M = out.matrix;
    const coeffPivots = out.pivots.filter(c => c < numVars);
    const steps = [...out.steps];

    // Check inconsistency: a row where all variable coefficients are 0, but RHS constant != 0
    const inconsistentRowIdx = M.findIndex(row =>
      row.slice(0, numVars).every(x => F.isZero(x)) && !F.isZero(row[numVars])
    );

    if (inconsistentRowIdx !== -1) {
      const rhsVal = M[inconsistentRowIdx][numVars];
      const classification = 'No solution';
      const solutionHTML = `<p>In Row ${inconsistentRowIdx + 1}, all variable coefficients are 0 while the constant on the right is ${esc(fmt(rhsVal))}. That gives the false equation <strong>0 = ${esc(fmt(rhsVal))}</strong>, so the system is inconsistent and has <strong>no solution</strong>.</p>`;
      steps.push(`<h3>Classification: No Solution (Inconsistent System)</h3>${solutionHTML}`);
      return { classification, solutionHTML, finalMatrix: M, steps };
    }

    const freeCols = Array.from({ length: numVars }, (_, i) => i).filter(i => !coeffPivots.includes(i));

    // GAUSS-JORDAN MODE (RREF)
    if (isGaussJordan) {
      if (coeffPivots.length === numVars) {
        const vals = Array(numVars).fill(F.ZERO);
        coeffPivots.forEach((col, rowIdx) => {
          vals[col] = M[rowIdx][numVars];
        });
        const classification = 'Unique solution';
        const solutionHTML = `<p>${vals.map((val, i) => `x<sub>${i + 1}</sub> = <strong>${esc(fmt(val))}</strong>`).join('<br>')}</p>`;
        steps.push(`<h3>Classification: Unique Solution</h3><p>Because every variable column (Columns 1 to ${numVars}) has a leading 1 in RREF and there are no contradictory rows, we can read the unique solution directly from the last column:</p>${solutionHTML}`);
        return { classification, solutionHTML, finalMatrix: M, steps };
      } else {
        const classification = 'Infinitely many solutions';
        const pivotRowByCol = new Map();
        coeffPivots.forEach((col, rowIdx) => pivotRowByCol.set(col, rowIdx));

        const paramNames = freeCols.map(f => `x<sub>${f + 1}</sub> = t<sub>${f + 1}</sub>`).join(', ');
        const lines = Array.from({ length: numVars }, (_, colIdx) => {
          if (freeCols.includes(colIdx)) {
            return `<li>x<sub>${colIdx + 1}</sub> = t<sub>${colIdx + 1}</sub> (free variable)</li>`;
          }
          const rIdx = pivotRowByCol.get(colIdx);
          let expr = `x<sub>${colIdx + 1}</sub> = ${esc(fmt(M[rIdx][numVars]))}`;
          for (const f of freeCols) {
            const coeff = F.neg(M[rIdx][f]);
            if (!F.isZero(coeff)) {
              expr += ` ${esc(fmtSigned(coeff))}t<sub>${f + 1}</sub>`;
            }
          }
          return `<li>${expr}</li>`;
        });
        const solutionHTML = `<p>There are ${coeffPivots.length} pivot variable(s) for ${numVars} unknowns, leaving ${freeCols.length} free variable(s) (${paramNames}). Writing each pivot variable in terms of the free parameter(s) gives:</p><ul>${lines.join('')}</ul>`;
        steps.push(`<h3>Classification: Infinitely Many Solutions</h3>${solutionHTML}`);
        return { classification, solutionHTML, finalMatrix: M, steps };
      }
    }

    // GAUSSIAN MODE (REF + BACK-SUBSTITUTION ONLY — NO RREF)
    if (coeffPivots.length === numVars) {
      const classification = 'Unique solution';
      const vals = Array(numVars).fill(F.ZERO);
      const backSteps = [];

      // Solve from bottom pivot row up to row 0
      for (let idx = coeffPivots.length - 1; idx >= 0; idx--) {
        const col = coeffPivots[idx];
        const row = M[idx];
        const rhs = row[numVars];

        // Build readable equation from REF row
        const lhsTerms = [];
        for (let c = col; c < numVars; c++) {
          if (F.isZero(row[c])) continue;
          const sign = row[c].n < 0n ? '−' : '+';
          const absCoeff = F.abs(row[c]);
          const coeffStr = F.isOne(absCoeff) ? '' : fmt(absCoeff);
          const variableTerm = `${coeffStr}x<sub>${c + 1}</sub>`;
          lhsTerms.push(c === col ? (row[c].n < 0n ? `− ${variableTerm}` : variableTerm) : `${sign} ${variableTerm}`);
        }
        const eqStr = `${lhsTerms.join(' ')} = ${fmt(rhs)}`;

        let sumKnown = F.ZERO;
        const subParts = [];
        for (let c = col + 1; c < numVars; c++) {
          if (!F.isZero(row[c])) {
            const prod = F.mul(row[c], vals[c]);
            sumKnown = F.add(sumKnown, prod);
            subParts.push(`${fmtParen(row[c])}(${fmt(vals[c])})`);
          }
        }
        const numerator = F.sub(rhs, sumKnown);
        const pivot = row[col];
        const solvedVal = F.div(numerator, pivot);
        vals[col] = solvedVal;

        if (subParts.length === 0) {
          backSteps.push(`<div class="work-line"><b>Row ${idx + 1}</b><span>From ${eqStr}, divide the right-hand side by the actual pivot ${esc(fmt(pivot))}: x<sub>${col + 1}</sub> = ${esc(fmt(numerator))} ÷ ${esc(fmt(pivot))} = <strong>${esc(fmt(solvedVal))}</strong>.</span></div>`);
        } else {
          backSteps.push(`<div class="work-line"><b>Row ${idx + 1}</b><span>Substitute the known variables into ${eqStr}, then divide by the actual pivot ${esc(fmt(pivot))}: x<sub>${col + 1}</sub> = (${esc(fmt(rhs))} − (${esc(subParts.join(' + '))})) ÷ ${esc(fmt(pivot))} = <strong>${esc(fmt(solvedVal))}</strong>.</span></div>`);
        }
      }

      const solutionHTML = `<p>${vals.map((val, i) => `x<sub>${i + 1}</sub> = <strong>${esc(fmt(val))}</strong>`).join('<br>')}</p>`;
      steps.push(`<h3>Classification: Unique Solution (from REF)</h3><p>Because every variable column (Columns 1 to ${numVars}) has a pivot in REF and there are no inconsistent rows, the system has a single unique solution. Now we use <strong>back-substitution</strong> starting from the bottom equation:</p>${backSteps.join('')}<h3>Final Solution</h3>${solutionHTML}`);
      return { classification, solutionHTML, finalMatrix: M, steps };
    } else {
      const classification = 'Infinitely many solutions';
      const paramNames = freeCols.map(f => `x<sub>${f + 1}</sub> = t<sub>${f + 1}</sub>`).join(', ');
      // Perform symbolic back-substitution on REF rows in terms of free parameters t_f
      // Represent each variable x_c as { constant: Frac, params: Map<freeCol, Frac> }
      const exprMap = new Map();
      for (const f of freeCols) {
        const pMap = new Map();
        pMap.set(f, F.ONE);
        exprMap.set(f, { constant: F.ZERO, params: pMap });
      }

      const backSteps = [];
      for (let idx = coeffPivots.length - 1; idx >= 0; idx--) {
        const col = coeffPivots[idx];
        const row = M[idx];
        let constant = row[numVars];
        const params = new Map();

        for (let c = col + 1; c < numVars; c++) {
          const coeff = row[c];
          if (F.isZero(coeff)) continue;
          const subExpr = exprMap.get(c);
          constant = F.sub(constant, F.mul(coeff, subExpr.constant));
          for (const [fCol, pCoeff] of subExpr.params.entries()) {
            const prev = params.get(fCol) || F.ZERO;
            params.set(fCol, F.sub(prev, F.mul(coeff, pCoeff)));
          }
        }
        const pivot = row[col];
        constant = F.div(constant, pivot);
        for (const [fCol, pCoeff] of params.entries()) {
          params.set(fCol, F.div(pCoeff, pivot));
        }
        exprMap.set(col, { constant, params });

        let rhsFormatted = esc(fmt(constant));
        for (const f of freeCols) {
          const pCoeff = params.get(f) || F.ZERO;
          if (!F.isZero(pCoeff)) {
            rhsFormatted += ` ${esc(fmtSigned(pCoeff))}t<sub>${f + 1}</sub>`;
          }
        }
        backSteps.push(`<div class="work-line"><b>Row ${idx + 1}</b><span>Solving for pivot variable x<sub>${col + 1}</sub> by back-substitution gives <strong>x<sub>${col + 1}</sub> = ${rhsFormatted}</strong>.</span></div>`);
      }

      const finalLines = Array.from({ length: numVars }, (_, colIdx) => {
        if (freeCols.includes(colIdx)) {
          return `<li>x<sub>${colIdx + 1}</sub> = t<sub>${colIdx + 1}</sub> (free variable)</li>`;
        }
        const e = exprMap.get(colIdx);
        let line = `x<sub>${colIdx + 1}</sub> = ${esc(fmt(e.constant))}`;
        for (const f of freeCols) {
          const pCoeff = e.params.get(f) || F.ZERO;
          if (!F.isZero(pCoeff)) {
            line += ` ${esc(fmtSigned(pCoeff))}t<sub>${f + 1}</sub>`;
          }
        }
        return `<li>${line}</li>`;
      });

      const solutionHTML = `<p>In REF, there are ${coeffPivots.length} pivot column(s) among the ${numVars} variable columns, leaving ${freeCols.length} free variable(s) (${paramNames}). Back-substituting from the bottom pivot row upward gives:</p><ul>${finalLines.join('')}</ul>`;
      steps.push(`<h3>Classification: Infinitely Many Solutions (from REF)</h3><p>Since the number of pivots (${coeffPivots.length}) is less than the number of variables (${numVars}) and there are no contradictory rows, we assign parameter(s) ${paramNames} to the non-pivot variable columns and back-substitute:</p>${backSteps.join('')}<h3>General Solution</h3>${solutionHTML}`);
      return { classification, solutionHTML, finalMatrix: M, steps };
    }
  }

  // --- HISTORY RENDERING HELPERS ---
  function renderHistorySection(name, hostId, formatter) {
    const host = $(hostId);
    const hist = load(name);
    if (!hist.length) {
      host.innerHTML = '<div class="history-empty">Your calculations will appear here.</div>';
      return;
    }
    host.innerHTML = hist.map(item => {
      const built = formatter(item);
      return `<article class="history-card" data-adv-card="${esc(item.id)}">
        <div class="history-card-head">
          <div>
            <span class="history-operation">${esc(built.title)}</span>
            <span class="history-time">${esc(new Date(item.time).toLocaleString())}</span>
          </div>
          <button class="delete-history" data-adv-delete="${esc(item.id)}" aria-label="Delete calculation">×</button>
        </div>
        <div class="solution-details">
          <div class="solution-content">${built.summary || ''}</div>
        </div>
        <details class="solution-details">
          <summary>Step-by-step solution</summary>
          <div class="solution-content">${built.steps}</div>
        </details>
      </article>`;
    }).join('');
  }

  function pushHistory(name, payload) {
    const h = load(name);
    h.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      time: Date.now(),
      ...payload
    });
    save(name, h);
  }

  function bindHistory(name, hostId, clearId, formatter) {
    renderHistorySection(name, hostId, formatter);
    $(clearId).addEventListener('click', () => {
      save(name, []);
      renderHistorySection(name, hostId, formatter);
    });
    $(hostId).addEventListener('click', e => {
      const b = e.target.closest('[data-adv-delete]');
      if (!b) return;
      save(name, load(name).filter(x => x.id !== b.dataset.advDelete));
      renderHistorySection(name, hostId, formatter);
    });
  }

  // --- FORMATTERS FOR MODULES 2, 3, 4 ---
  function formatDetEntry(item) {
    const A = deserM(item.A);
    const op = item.op;
    const blocks = [];
    let summary = `<p>Input Matrix A:</p>${matrixHTML(A)}`;
    if (op === 'det' || op === 'both') {
      const d = determinant(A);
      blocks.push('<h3>Determinant Calculation</h3>' + d.steps.join(''));
      summary += `<p><strong>det(A) = ${esc(fmt(d.value))}</strong></p>`;
    }
    if (op === 'inverse' || op === 'both') {
      const inv = inverse(A);
      blocks.push('<h3>Inverse Calculation via Gauss-Jordan</h3>' + inv.steps.join(''));
      summary += inv.value
        ? `<p><strong>Inverse Matrix A<sup>−1</sup>:</strong></p>${matrixHTML(inv.value)}`
        : '<p><strong>Inverse does not exist (the matrix is singular because det(A) = 0).</strong></p>';
    }
    const title = op === 'det' ? 'Determinant' : op === 'inverse' ? 'Matrix Inverse' : 'Determinant and Inverse';
    return { title, summary, steps: blocks.join('') };
  }

  function initDet() {
    renderEditor('det');
    $('detN').addEventListener('change', () => {
      try { renderEditor('det'); clearError('detError'); } catch (e) { showError('detError', e.message); }
    });
    $('detCalculate').addEventListener('click', () => {
      clearError('detError');
      try {
        const n = bounded('detN');
        const A = readGrid('detGrid', n, n);
        const op = $('detOperation').value;
        pushHistory('determinants', { op, A: serM(A) });
        renderHistorySection('determinants', 'detHistory', formatDetEntry);
      } catch (e) {
        showError('detError', e.message);
      }
    });
    bindHistory('determinants', 'detHistory', 'detClearHistory', formatDetEntry);
  }

  function formatElimEntry(item) {
    const A = deserM(item.A);
    const red = Boolean(item.reduced);
    const out = reduceMatrix(A, red, -1);
    const piv = out.pivots.map(i => `Column ${i + 1}`);
    const summary = `<p><strong>${red ? 'Reduced Row Echelon Form (RREF)' : 'Row Echelon Form (REF)'}:</strong></p>${matrixHTML(out.matrix)}<p>Pivot columns: ${piv.length ? piv.join(', ') : 'None'}.</p>`;
    return {
      title: red ? 'Gauss-Jordan Elimination (RREF)' : 'Gaussian Elimination (REF)',
      summary,
      steps: out.steps.join('')
    };
  }

  function initElim() {
    renderEditor('elim');
    ['elimRows', 'elimCols'].forEach(id => $(id).addEventListener('change', () => {
      try { renderEditor('elim'); clearError('elimError'); } catch (e) { showError('elimError', e.message); }
    }));
    $('elimCalculate').addEventListener('click', () => {
      clearError('elimError');
      try {
        const r = bounded('elimRows');
        const c = bounded('elimCols');
        const A = readGrid('elimGrid', r, c);
        const red = $('elimMethod').value === 'jordan';
        pushHistory('elimination', { reduced: red, A: serM(A) });
        renderHistorySection('elimination', 'elimHistory', formatElimEntry);
      } catch (e) {
        showError('elimError', e.message);
      }
    });
    bindHistory('elimination', 'elimHistory', 'elimClearHistory', formatElimEntry);
  }

  function formatSysEntry(item) {
    const A = deserM(item.A);
    const v = item.vars;
    const red = Boolean(item.reduced);
    const solved = solveLinearSystem(A, v, red);
    const formLabel = red ? 'Reduced Row Echelon Form (RREF)' : 'Row Echelon Form (REF)';
    const summary = `<p><strong>Classification: ${esc(solved.classification)}</strong></p>${solved.solutionHTML}<p>${formLabel}:</p>${matrixHTML(solved.finalMatrix, v)}`;
    return {
      title: `Linear System (${red ? 'Gauss-Jordan' : 'Gaussian'}) — ${solved.classification}`,
      summary,
      steps: solved.steps.join('')
    };
  }

  function initSys() {
    renderEditor('sys');
    ['sysRows', 'sysVars'].forEach(id => $(id).addEventListener('change', () => {
      try { renderEditor('sys'); clearError('sysError'); } catch (e) { showError('sysError', e.message); }
    }));
    $('sysCalculate').addEventListener('click', () => {
      clearError('sysError');
      try {
        const r = bounded('sysRows');
        const v = bounded('sysVars');
        const A = readGrid('sysGrid', r, v + 1);
        const red = $('sysMethod').value === 'jordan';
        pushHistory('systems', { reduced: red, vars: v, A: serM(A) });
        renderHistorySection('systems', 'sysHistory', formatSysEntry);
      } catch (e) {
        showError('sysError', e.message);
      }
    });
    bindHistory('systems', 'sysHistory', 'sysClearHistory', formatSysEntry);
  }

  // --- 4. 2D VECTOR OPERATIONS ---
  function simplifyRadical(nBig) {
    // Returns { outside: BigInt, inside: BigInt } for sqrt(nBig) where nBig >= 0n
    if (nBig === 0n) return { outside: 0n, inside: 1n };
    let outside = 1n;
    let inside = nBig;
    let d = 2n;
    while (d * d <= inside) {
      while (inside % (d * d) === 0n) {
        outside *= d;
        inside /= (d * d);
      }
      d += d === 2n ? 1n : 2n;
      if (d > 100000n) break; // safety guard for huge numbers
    }
    return { outside, inside };
  }

  function formatExactSqrtFraction(q) {
    // q is non-negative Frac n/d -> sqrt(n/d) = sqrt(n*d) / d
    if (F.isZero(q)) return { exact: '0', decimal: '0' };
    const prod = q.n * q.d;
    const { outside, inside } = simplifyRadical(prod);
    const reduced = F.normalize(outside, q.d);
    const dec = Math.sqrt(F.toNumber(q));
    const decStr = Number.isInteger(dec) ? String(dec) : String(Number(dec.toFixed(6)));

    if (inside === 1n) {
      const exactStr = F.formatDisplay(reduced, 'fraction');
      return { exact: exactStr, decimal: decStr };
    }
    const coeffStr = reduced.n === 1n ? '' : String(reduced.n);
    const topStr = `${coeffStr}√${inside}`;
    const exactStr = reduced.d === 1n ? topStr : `${topStr}/${reduced.d}`;
    return { exact: exactStr, decimal: decStr };
  }

  function vectorTuple(v) {
    return `(${fmt(v[0])}, ${fmt(v[1])})`;
  }

  function renderVectorCanvas(vectors, resultVec, op) {
    const svg = $('vecCanvas');
    if (!svg) return;
    const pts = [[0, 0]];
    vectors.forEach(v => pts.push([F.toNumber(v.vec[0]), F.toNumber(v.vec[1])]));
    if (resultVec) {
      pts.push([F.toNumber(resultVec.vec[0]), F.toNumber(resultVec.vec[1])]);
    }
    // For vector addition, also include the tip-to-tail intermediate point u
    let maxCoord = 5;
    for (const [x, y] of pts) {
      if (Number.isFinite(x)) maxCoord = Math.max(maxCoord, Math.abs(x) * 1.3);
      if (Number.isFinite(y)) maxCoord = Math.max(maxCoord, Math.abs(y) * 1.3);
    }
    const bound = Math.ceil(maxCoord);
    const size = 320;
    const pad = 32;
    const span = size - pad * 2;
    const toX = x => pad + ((x + bound) / (2 * bound)) * span;
    const toY = y => size - pad - ((y + bound) / (2 * bound)) * span;

    const ox = toX(0);
    const oy = toY(0);

    const gridLines = [];
    const step = bound <= 10 ? 1 : Math.ceil(bound / 6);
    for (let g = -bound; g <= bound; g += step) {
      const gx = toX(g);
      const gy = toY(g);
      const cls = g === 0 ? 'xf-axis-line' : 'xf-grid-line';
      gridLines.push(`<line x1="${gx}" y1="${pad}" x2="${gx}" y2="${size - pad}" class="${cls}"></line>`);
      gridLines.push(`<line x1="${pad}" y1="${gy}" x2="${size - pad}" y2="${gy}" class="${cls}"></line>`);
    }

    const defs = `
      <defs>
        <marker id="arrow-u" markerWidth="8" markerHeight="8" refX="7" refY="3.5" orient="auto">
          <polygon points="0 0, 8 3.5, 0 7" fill="#35e0d0"></polygon>
        </marker>
        <marker id="arrow-v" markerWidth="8" markerHeight="8" refX="7" refY="3.5" orient="auto">
          <polygon points="0 0, 8 3.5, 0 7" fill="#a78bfa"></polygon>
        </marker>
        <marker id="arrow-r" markerWidth="9" markerHeight="9" refX="7.5" refY="4" orient="auto">
          <polygon points="0 0, 9 4, 0 8" fill="#f472b6"></polygon>
        </marker>
      </defs>
    `;

    const arrows = [];
    const labels = [];

    vectors.forEach((item, idx) => {
      const startX = item.from ? toX(F.toNumber(item.from[0])) : ox;
      const startY = item.from ? toY(F.toNumber(item.from[1])) : oy;
      const endX = toX(F.toNumber(item.to ? item.to[0] : item.vec[0]));
      const endY = toY(F.toNumber(item.to ? item.to[1] : item.vec[1]));
      const color = idx === 0 ? '#35e0d0' : '#a78bfa';
      const marker = idx === 0 ? 'url(#arrow-u)' : 'url(#arrow-v)';
      const dash = item.dashed ? ' stroke-dasharray="4 3"' : '';
      if (Math.hypot(endX - startX, endY - startY) > 2) {
        arrows.push(`<line x1="${startX.toFixed(1)}" y1="${startY.toFixed(1)}" x2="${endX.toFixed(1)}" y2="${endY.toFixed(1)}" stroke="${color}" stroke-width="2.3"${dash} marker-end="${marker}"></line>`);
      }
      labels.push(`<text x="${(endX + 6).toFixed(1)}" y="${(endY - 6).toFixed(1)}" fill="${color}" font-size="11" font-weight="700" font-family="Space Grotesk, sans-serif">${esc(item.label)}</text>`);
    });

    if (resultVec) {
      const rx = toX(F.toNumber(resultVec.vec[0]));
      const ry = toY(F.toNumber(resultVec.vec[1]));
      if (Math.hypot(rx - ox, ry - oy) > 2) {
        arrows.push(`<line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#f472b6" stroke-width="2.7" marker-end="url(#arrow-r)"></line>`);
      }
      labels.push(`<text x="${(rx + 6).toFixed(1)}" y="${(ry + 14).toFixed(1)}" fill="#f9a8d4" font-size="11" font-weight="700" font-family="Space Grotesk, sans-serif">${esc(resultVec.label)}</text>`);
    }

    svg.innerHTML = `${defs}${gridLines.join('')}${arrows.join('')}<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="3.5" fill="#f8fafc"></circle>${labels.join('')}`;
  }

  function computeVectorOperation(payload) {
    const op = payload.op;
    const u = [deserQ(payload.ux), deserQ(payload.uy)];
    const v = [deserQ(payload.vx), deserQ(payload.vy)];
    const k = deserQ(payload.k);

    if (op === 'add') {
      const rx = F.add(u[0], v[0]);
      const ry = F.add(u[1], v[1]);
      const r = [rx, ry];
      const title = `Vector Addition: u + v`;
      const summary = `
        <p><strong>Formula:</strong> u + v = (u<sub>x</sub> + v<sub>x</sub>, u<sub>y</sub> + v<sub>y</sub>)</p>
        <p><strong>Inputs:</strong> u = ${esc(vectorTuple(u))}, v = ${esc(vectorTuple(v))}</p>
        <p><strong>Result Vector:</strong> u + v = <strong>${esc(vectorTuple(r))}</strong></p>
      `;
      const steps = `
        <p>To add two 2D vectors, we add their horizontal (x) components together and their vertical (y) components together using <strong>u + v = (u<sub>x</sub> + v<sub>x</sub>, u<sub>y</sub> + v<sub>y</sub>)</strong>.</p>
        <div class="work-line"><b>x-component</b><span>${esc(fmt(u[0]))} + ${esc(fmtParen(v[0]))} = <strong>${esc(fmt(rx))}</strong></span></div>
        <div class="work-line"><b>y-component</b><span>${esc(fmt(u[1]))} + ${esc(fmtParen(v[1]))} = <strong>${esc(fmt(ry))}</strong></span></div>
        <p>Combining both components gives the sum vector <strong>u + v = ${esc(vectorTuple(r))}</strong>.</p>
      `;
      return {
        title,
        summary,
        steps,
        plotVectors: [
          { vec: u, label: `u ${vectorTuple(u)}` },
          { vec: v, from: u, to: r, dashed: true, label: `v ${vectorTuple(v)}` }
        ],
        plotResult: { vec: r, label: `u + v ${vectorTuple(r)}` }
      };
    }

    if (op === 'subtract') {
      const rx = F.sub(u[0], v[0]);
      const ry = F.sub(u[1], v[1]);
      const r = [rx, ry];
      const title = `Vector Subtraction: u − v`;
      const summary = `
        <p><strong>Formula:</strong> u − v = (u<sub>x</sub> − v<sub>x</sub>, u<sub>y</sub> − v<sub>y</sub>)</p>
        <p><strong>Inputs:</strong> u = ${esc(vectorTuple(u))}, v = ${esc(vectorTuple(v))}</p>
        <p><strong>Result Vector:</strong> u − v = <strong>${esc(vectorTuple(r))}</strong></p>
      `;
      const steps = `
        <p>To subtract vector v from vector u, we subtract each component of v from the matching component of u using <strong>u − v = (u<sub>x</sub> − v<sub>x</sub>, u<sub>y</sub> − v<sub>y</sub>)</strong>.</p>
        <div class="work-line"><b>x-component</b><span>${esc(fmt(u[0]))} − ${esc(fmtParen(v[0]))} = <strong>${esc(fmt(rx))}</strong></span></div>
        <div class="work-line"><b>y-component</b><span>${esc(fmt(u[1]))} − ${esc(fmtParen(v[1]))} = <strong>${esc(fmt(ry))}</strong></span></div>
        <p>Putting the components together gives <strong>u − v = ${esc(vectorTuple(r))}</strong>.</p>
      `;
      return {
        title,
        summary,
        steps,
        plotVectors: [
          { vec: u, label: `u ${vectorTuple(u)}` },
          { vec: v, label: `v ${vectorTuple(v)}` }
        ],
        plotResult: { vec: r, label: `u − v ${vectorTuple(r)}` }
      };
    }

    if (op === 'scalar') {
      const rx = F.mul(k, u[0]);
      const ry = F.mul(k, u[1]);
      const r = [rx, ry];
      const title = `Scalar Multiplication: ${fmt(k)}u`;
      const summary = `
        <p><strong>Formula:</strong> k · u = (k × u<sub>x</sub>, k × u<sub>y</sub>)</p>
        <p><strong>Inputs:</strong> k = ${esc(fmt(k))}, u = ${esc(vectorTuple(u))}</p>
        <p><strong>Scaled Vector:</strong> ku = <strong>${esc(vectorTuple(r))}</strong></p>
      `;
      const steps = `
        <p>To scale vector u by k = <strong>${esc(fmt(k))}</strong>, we multiply both the x-component and y-component by k using <strong>k · u = (k × u<sub>x</sub>, k × u<sub>y</sub>)</strong>.</p>
        <div class="work-line"><b>x-component</b><span>${esc(fmtParen(k))} × ${esc(fmtParen(u[0]))} = <strong>${esc(fmt(rx))}</strong></span></div>
        <div class="work-line"><b>y-component</b><span>${esc(fmtParen(k))} × ${esc(fmtParen(u[1]))} = <strong>${esc(fmt(ry))}</strong></span></div>
        <p>This stretches, shrinks, or reverses u to give <strong>ku = ${esc(vectorTuple(r))}</strong>.</p>
      `;
      return {
        title,
        summary,
        steps,
        plotVectors: [
          { vec: u, label: `u ${vectorTuple(u)}` }
        ],
        plotResult: { vec: r, label: `${fmt(k)}u ${vectorTuple(r)}` }
      };
    }

    if (op === 'dot') {
      const prodX = F.mul(u[0], v[0]);
      const prodY = F.mul(u[1], v[1]);
      const dotVal = F.add(prodX, prodY);
      const orthoNote = F.isZero(dotVal)
        ? 'Since the dot product is 0, vectors u and v are perpendicular (orthogonal).'
        : 'Because the dot product is a single number (scalar), it measures how much the two vectors align.';
      const title = `Dot Product: u · v`;
      const summary = `
        <p><strong>Formula:</strong> u · v = (u<sub>x</sub> × v<sub>x</sub>) + (u<sub>y</sub> × v<sub>y</sub>)</p>
        <p><strong>Inputs:</strong> u = ${esc(vectorTuple(u))}, v = ${esc(vectorTuple(v))}</p>
        <p><strong>Dot Product:</strong> u · v = <strong>${esc(fmt(dotVal))}</strong></p>
      `;
      const steps = `
        <p>To compute the dot product of u and v, we multiply their matching components and add the two products together using <strong>u · v = u<sub>x</sub>v<sub>x</sub> + u<sub>y</sub>v<sub>y</sub></strong>.</p>
        <div class="work-line"><b>Multiply x's</b><span>${esc(fmtParen(u[0]))} × ${esc(fmtParen(v[0]))} = <strong>${esc(fmt(prodX))}</strong></span></div>
        <div class="work-line"><b>Multiply y's</b><span>${esc(fmtParen(u[1]))} × ${esc(fmtParen(v[1]))} = <strong>${esc(fmt(prodY))}</strong></span></div>
        <div class="work-line"><b>Add products</b><span>${esc(fmt(prodX))} + ${esc(fmtParen(prodY))} = <strong>${esc(fmt(dotVal))}</strong></span></div>
        <p>${esc(orthoNote)}</p>
      `;
      return {
        title,
        summary,
        steps,
        plotVectors: [
          { vec: u, label: `u ${vectorTuple(u)}` },
          { vec: v, label: `v ${vectorTuple(v)}` }
        ],
        plotResult: null
      };
    }

    if (op === 'magnitude') {
      const xSq = F.mul(u[0], u[0]);
      const ySq = F.mul(u[1], u[1]);
      const sumSq = F.add(xSq, ySq);
      const magInfo = formatExactSqrtFraction(sumSq);
      const displayMag = displayMode === 'decimal'
        ? magInfo.decimal
        : (magInfo.exact === magInfo.decimal ? magInfo.exact : `${magInfo.exact} (≈ ${magInfo.decimal})`);
      const title = `Vector Magnitude: ||u||`;
      const summary = `
        <p><strong>Formula:</strong> ||u|| = √(u<sub>x</sub>² + u<sub>y</sub>²)</p>
        <p><strong>Input:</strong> u = ${esc(vectorTuple(u))}</p>
        <p><strong>Magnitude (Length):</strong> ||u|| = <strong>${esc(displayMag)}</strong></p>
      `;
      const steps = `
        <p>To find the length (magnitude) of vector u, we apply the Pythagorean theorem to its components using <strong>||u|| = √(u<sub>x</sub>² + u<sub>y</sub>²)</strong>.</p>
        <div class="work-line"><b>Square x</b><span>(${esc(fmt(u[0]))})² = <strong>${esc(fmt(xSq))}</strong></span></div>
        <div class="work-line"><b>Square y</b><span>(${esc(fmt(u[1]))})² = <strong>${esc(fmt(ySq))}</strong></span></div>
        <div class="work-line"><b>Sum squares</b><span>${esc(fmt(xSq))} + ${esc(fmt(ySq))} = <strong>${esc(fmt(sumSq))}</strong></span></div>
        <div class="work-line"><b>Square root</b><span>√(${esc(fmt(sumSq))}) = <strong>${esc(displayMag)}</strong></span></div>
      `;
      return {
        title,
        summary,
        steps,
        plotVectors: [
          { vec: u, label: `u ${vectorTuple(u)}` }
        ],
        plotResult: null
      };
    }

    throw new Error('Please select one of the available vector operations.');

  }

  function updateVectorUIState() {
    const op = $('vecOperation').value;
    const needsV = ['add', 'subtract', 'dot'].includes(op);
    const needsK = op === 'scalar';
    $('vecBCard').hidden = !needsV;
    $('vecScalarWrap').hidden = !needsK;

    $('vecALabel').textContent = 'Vector u (uₓ, uᵧ)';
    $('vecBLabel').textContent = 'Vector v (vₓ, vᵧ)';
  }

  function readVectorInputs() {
    const op = $('vecOperation').value;
    const ux = F.fromString($('vecUx').value);
    const uy = F.fromString($('vecUy').value);
    const needsV = ['add', 'subtract', 'dot'].includes(op);
    const needsK = op === 'scalar';
    const vx = needsV ? F.fromString($('vecVx').value) : F.ZERO;
    const vy = needsV ? F.fromString($('vecVy').value) : F.ZERO;
    const k = needsK ? F.fromString($('vecScalar').value) : F.ONE;
    return {
      op,
      ux: serQ(ux),
      uy: serQ(uy),
      vx: serQ(vx),
      vy: serQ(vy),
      k: serQ(k)
    };
  }

  function formatVectorEntry(item) {
    const res = computeVectorOperation(item);
    return { title: res.title, summary: res.summary, steps: res.steps };
  }

  function clearVectorPreview() {
    $('vecLiveSummary').innerHTML = '<p>Enter the vector components, then select <strong>Calculate &amp; Save</strong> to see the result and steps.</p>';
    renderVectorCanvas([], null, $('vecOperation').value);
  }

  function previewVectorResult(saveToHistory) {
    clearError('vecError');
    const op = $('vecOperation').value;
    const requiredIds = ['vecUx', 'vecUy'];
    if (['add', 'subtract', 'dot'].includes(op)) requiredIds.push('vecVx', 'vecVy');
    if (op === 'scalar') requiredIds.push('vecScalar');
    const missing = requiredIds.find(id => !$(`${id}`).value.trim());
    if (missing) {
      if (saveToHistory) {
        const field = $(missing);
        field.focus();
        showError('vecError', 'Please enter all required vector components and the scalar value, if needed.');
      } else {
        clearVectorPreview();
      }
      return;
    }
    try {
      const payload = readVectorInputs();
      const res = computeVectorOperation(payload);
      $('vecLiveSummary').innerHTML = res.summary;
      renderVectorCanvas(res.plotVectors, res.plotResult, payload.op);
      if (saveToHistory) {
        pushHistory('applications', payload);
        renderHistorySection('applications', 'appHistory', formatVectorEntry);
      }
    } catch (e) {
      showError('vecError', e.message);
    }
  }

  function initVectors() {
    if (!$('vecOperation')) return;
    updateVectorUIState();

    $('vecOperation').addEventListener('change', () => {
      updateVectorUIState();
      previewVectorResult(false);
    });

    $('vecReset').addEventListener('click', () => {
      ['vecUx', 'vecUy', 'vecVx', 'vecVy', 'vecScalar'].forEach(id => { $(id).value = ''; });
      clearError('vecError');
      clearVectorPreview();
    });

    $('vecCalculate').addEventListener('click', () => previewVectorResult(true));

    // Initial live preview without creating a history record on page load
    previewVectorResult(false);
    bindHistory('applications', 'appHistory', 'appClearHistory', formatVectorEntry);
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-adv-size]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.advSize;
      $(id).value = Math.max(1, Math.min(MAX, Number($(id).value) + Number(btn.dataset.step)));
      const kind = id.startsWith('det') ? 'det' : id.startsWith('elim') ? 'elim' : 'sys';
      try {
        renderEditor(kind);
        clearError(kind === 'det' ? 'detError' : kind === 'elim' ? 'elimError' : 'sysError');
      } catch (e) {
        showError(kind === 'det' ? 'detError' : kind === 'elim' ? 'elimError' : 'sysError', e.message);
      }
    }));

    document.querySelectorAll('[data-adv-reset]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.advReset;
      $(id).querySelectorAll('input').forEach(x => { x.value = ''; });
    }));

    initDet();
    initElim();
    initSys();
    initVectors();

    document.addEventListener('matrixmate:display-mode', e => {
      displayMode = e.detail?.mode === 'decimal' ? 'decimal' : 'fraction';
      renderHistorySection('determinants', 'detHistory', formatDetEntry);
      renderHistorySection('elimination', 'elimHistory', formatElimEntry);
      renderHistorySection('systems', 'sysHistory', formatSysEntry);
      renderHistorySection('applications', 'appHistory', formatVectorEntry);
      previewVectorResult(false);
    });
  });
})();
