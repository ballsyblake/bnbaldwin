// Hacklab mini SQL engine. Just enough SQL (SELECT, WHERE, AND/OR, LIKE,
// UNION, ORDER BY, LIMIT, comments) to let a fake website be vulnerable to
// SQL injection in a realistic way. Runs on in-memory tables only.
(function () {
  'use strict';

  function SqlError(msg) { this.message = msg; }

  function syntax(near) {
    return new SqlError("You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '" + String(near).slice(0, 40) + "' at line 1");
  }

  var KEYWORDS = ['SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'LIKE', 'UNION', 'ALL', 'ORDER', 'BY', 'ASC', 'DESC', 'LIMIT', 'NULL'];

  function tokenize(sql) {
    var toks = [], i = 0;
    while (i < sql.length) {
      var c = sql[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '-' && sql[i + 1] === '-') break;          // comment: rest ignored
      if (c === '#') break;
      if (c === '/' && sql[i + 1] === '*') { var e = sql.indexOf('*/', i + 2); if (e < 0) break; i = e + 2; continue; }
      if (c === "'" || c === '"') {
        var q = c, s = '', j = i + 1, closed = false;
        while (j < sql.length) {
          if (sql[j] === q && sql[j + 1] === q) { s += q; j += 2; continue; }
          if (sql[j] === '\\' && j + 1 < sql.length) { s += sql[j + 1]; j += 2; continue; }
          if (sql[j] === q) { closed = true; break; }
          s += sql[j]; j++;
        }
        if (!closed) throw syntax(sql.slice(i));
        toks.push({ t: 'str', v: s, raw: sql.slice(i) });
        i = j + 1; continue;
      }
      if (/[0-9]/.test(c)) { var m = /^[0-9]+(\.[0-9]+)?/.exec(sql.slice(i)); toks.push({ t: 'num', v: Number(m[0]), raw: sql.slice(i) }); i += m[0].length; continue; }
      if (/[A-Za-z_]/.test(c)) {
        var w = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(sql.slice(i))[0];
        var up = w.toUpperCase();
        toks.push(KEYWORDS.indexOf(up) > -1 ? { t: 'kw', v: up, raw: sql.slice(i) } : { t: 'id', v: w.toLowerCase(), raw: sql.slice(i) });
        i += w.length; continue;
      }
      var two = sql.substr(i, 2);
      if (['<>', '!=', '<=', '>=', '||', '&&'].indexOf(two) > -1) { toks.push({ t: 'op', v: two === '||' ? 'OR' : two === '&&' ? 'AND' : two, raw: sql.slice(i) }); i += 2; continue; }
      if ('=<>(),*;'.indexOf(c) > -1) { toks.push({ t: 'op', v: c, raw: sql.slice(i) }); i++; continue; }
      throw syntax(sql.slice(i));
    }
    return toks;
  }

  function Parser(toks) { this.toks = toks; this.i = 0; }
  Parser.prototype.peek = function () { return this.toks[this.i]; };
  Parser.prototype.next = function () { return this.toks[this.i++]; };
  Parser.prototype.is = function (t, v) { var k = this.peek(); return k && k.t === t && (v === undefined || k.v === v); };
  Parser.prototype.isKw = function (v) { var k = this.peek(); return k && (k.t === 'kw' || k.t === 'op') && k.v === v; };
  Parser.prototype.expect = function (t, v) {
    var k = this.next();
    if (!k || k.t !== t || (v !== undefined && k.v !== v)) throw syntax(k ? k.raw : '');
    return k;
  };

  Parser.prototype.query = function () {
    var parts = [this.select()];
    while (this.isKw('UNION')) { this.next(); if (this.isKw('ALL')) this.next(); parts.push(this.select()); }
    var order = null, limit = null;
    if (this.isKw('ORDER')) { this.next(); this.expect('kw', 'BY'); var k = this.next(); if (!k || (k.t !== 'id' && k.t !== 'num')) throw syntax(k ? k.raw : ''); order = { by: k.v, desc: false }; if (this.isKw('DESC')) { this.next(); order.desc = true; } else if (this.isKw('ASC')) this.next(); }
    if (this.isKw('LIMIT')) { this.next(); limit = this.expect('num').v; }
    if (this.is('op', ';')) { this.next(); if (this.peek()) throw new SqlError('Stacked queries are not allowed by this database driver (only one statement per request).'); }
    if (this.peek()) throw syntax(this.peek().raw);
    return { parts: parts, order: order, limit: limit };
  };

  Parser.prototype.select = function () {
    this.expect('kw', 'SELECT');
    var cols = [];
    do {
      if (this.is('op', '*')) { this.next(); cols.push({ star: true }); }
      else cols.push(this.primary());
    } while (this.is('op', ',') && this.next());
    var from = null;
    if (this.isKw('FROM')) { this.next(); from = this.expect('id').v; }
    var where = null;
    if (this.isKw('WHERE')) { this.next(); where = this.expr(); }
    return { cols: cols, from: from, where: where };
  };

  Parser.prototype.expr = function () {
    var l = this.and();
    while (this.isKw('OR')) { this.next(); l = { op: 'OR', l: l, r: this.and() }; }
    return l;
  };
  Parser.prototype.and = function () {
    var l = this.not();
    while (this.isKw('AND')) { this.next(); l = { op: 'AND', l: l, r: this.not() }; }
    return l;
  };
  Parser.prototype.not = function () {
    if (this.isKw('NOT')) { this.next(); return { op: 'NOT', l: this.not() }; }
    return this.cmp();
  };
  Parser.prototype.cmp = function () {
    var l = this.primary();
    var k = this.peek();
    if (k && ((k.t === 'op' && ['=', '<>', '!=', '<', '>', '<=', '>='].indexOf(k.v) > -1) || (k.t === 'kw' && k.v === 'LIKE'))) {
      this.next();
      return { op: k.v, l: l, r: this.primary() };
    }
    return l;
  };
  Parser.prototype.primary = function () {
    var k = this.next();
    if (!k) throw syntax('');
    if (k.t === 'str' || k.t === 'num') return { lit: k.v };
    if (k.t === 'kw' && k.v === 'NULL') return { lit: null };
    if (k.t === 'id') return { col: k.v.split('.').pop() };
    if (k.t === 'op' && k.v === '(') { var e = this.expr(); this.expect('op', ')'); return e; }
    throw syntax(k.raw);
  };

  function num(v) { if (typeof v === 'number') return v; var m = /^\s*-?[0-9]+(\.[0-9]+)?/.exec(String(v)); return m ? Number(m[0]) : 0; }
  function truthy(v) { return v !== null && num(v) !== 0; }

  function evalExpr(e, row) {
    if ('lit' in e) return e.lit;
    if (e.col) {
      if (!(e.col in row)) throw new SqlError("Unknown column '" + e.col + "' in 'where clause'");
      return row[e.col];
    }
    if (e.op === 'OR') return truthy(evalExpr(e.l, row)) || truthy(evalExpr(e.r, row)) ? 1 : 0;
    if (e.op === 'AND') return truthy(evalExpr(e.l, row)) && truthy(evalExpr(e.r, row)) ? 1 : 0;
    if (e.op === 'NOT') return truthy(evalExpr(e.l, row)) ? 0 : 1;
    var a = evalExpr(e.l, row), b = evalExpr(e.r, row);
    if (a === null || b === null) return null;
    if (e.op === 'LIKE') {
      var re = new RegExp('^' + String(b).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
      return re.test(String(a)) ? 1 : 0;
    }
    var bothNum = typeof a === 'number' || typeof b === 'number';
    var x = bothNum ? num(a) : String(a), y = bothNum ? num(b) : String(b);
    switch (e.op) {
      case '=': return x === y ? 1 : 0;
      case '<>': case '!=': return x !== y ? 1 : 0;
      case '<': return x < y ? 1 : 0;
      case '>': return x > y ? 1 : 0;
      case '<=': return x <= y ? 1 : 0;
      case '>=': return x >= y ? 1 : 0;
    }
    return 0;
  }

  function runSelect(s, db) {
    var table = s.from ? db[s.from] : { cols: [], rows: [{}] };
    if (!table) throw new SqlError("Table 'shop." + s.from + "' doesn't exist");
    var names = [];
    s.cols.forEach(function (c) {
      if (c.star) names = names.concat(table.cols);
      else if (c.col) {
        if (table.cols.indexOf(c.col) < 0) throw new SqlError("Unknown column '" + c.col + "' in 'field list'");
        names.push(c.col);
      } else names.push(String(c.lit));
    });
    var rows = table.rows.filter(function (r) { return !s.where || truthy(evalExpr(s.where, r)); });
    return {
      cols: names,
      rows: rows.map(function (r) {
        var out = [];
        s.cols.forEach(function (c) {
          if (c.star) table.cols.forEach(function (n) { out.push(r[n]); });
          else if (c.col) out.push(r[c.col]);
          else out.push(c.lit);
        });
        return out;
      })
    };
  }

  // Execute SQL against db = { tableName: { cols: [...], rows: [{...}] } }
  // Returns { cols, rows } or throws { message }.
  function execute(sql, db) {
    var p = new Parser(tokenize(sql));
    var q = p.query();
    var results = q.parts.map(function (s) { return runSelect(s, db); });
    var first = results[0];
    var rows = first.rows.slice();
    for (var i = 1; i < results.length; i++) {
      if (results[i].cols.length !== first.cols.length) throw new SqlError('The used SELECT statements have a different number of columns');
      rows = rows.concat(results[i].rows);
    }
    if (q.order) {
      var idx = typeof q.order.by === 'number' ? q.order.by - 1 : first.cols.indexOf(q.order.by);
      if (idx < 0 || idx >= first.cols.length) throw new SqlError("Unknown column '" + q.order.by + "' in 'order clause'");
      rows.sort(function (a, b) { var x = a[idx], y = b[idx]; return (x > y ? 1 : x < y ? -1 : 0) * (q.order.desc ? -1 : 1); });
    }
    if (q.limit !== null) rows = rows.slice(0, q.limit);
    return { cols: first.cols, rows: rows };
  }

  window.Hack = window.Hack || {};
  window.Hack.sql = execute;
})();
