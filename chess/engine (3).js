
/* Copyright (c) 2026 Nabil Twfiq. All rights reserved.
   الشطرنج · Chess engine: the rules and the computer opponent.

   This file is the whole game's brain and it knows nothing about the page.
   It runs in the page (as a plain script that defines Chess) and in the
   worker (through importScripts) so the computer can think off the main
   thread and never freeze the board.

   Board: a flat array of 64, index = rank * 8 + file, so a1 is 0 and h8 is 63.
   A piece is one character: upper case white, lower case black. Empty is null.
   A position is a plain object, and every function returns a new position
   instead of changing the one it was given, so a move can never be applied
   twice by accident.
*/
(function (root) {
  "use strict";

  var START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  var KNIGHT_D = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  var ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var KING_D = DIAG.concat(ORTH);

  function isWhite(p) { return !!p && p === p.toUpperCase(); }
  function colorOf(p) { return isWhite(p) ? "w" : "b"; }
  function fileOf(sq) { return sq & 7; }
  function rankOf(sq) { return sq >> 3; }
  function onBoard(f, r) { return f >= 0 && f < 8 && r >= 0 && r < 8; }
  function sqName(sq) { return "abcdefgh".charAt(fileOf(sq)) + (rankOf(sq) + 1); }
  function nameToSq(name) {
    var f = "abcdefgh".indexOf(name.charAt(0));
    var r = parseInt(name.charAt(1), 10) - 1;
    return onBoard(f, r) ? r * 8 + f : -1;
  }

  function emptyPos() {
    return {
      b: new Array(64).fill(null),
      t: "w",
      c: { K: false, Q: false, k: false, q: false },
      ep: -1,
      half: 0,
      full: 1
    };
  }

  function parseFEN(fen) {
    var pos = emptyPos();
    var parts = String(fen || START_FEN).trim().split(/\s+/);
    var rows = parts[0].split("/");
    for (var r = 0; r < 8; r++) {
      var row = rows[r] || "";
      var f = 0;
      for (var i = 0; i < row.length; i++) {
        var ch = row.charAt(i);
        if (ch >= "1" && ch <= "8") {
          f += parseInt(ch, 10);
        } else {
          pos.b[(7 - r) * 8 + f] = ch;
          f += 1;
        }
      }
    }
    pos.t = parts[1] === "b" ? "b" : "w";
    var cast = parts[2] || "-";
    pos.c.K = cast.indexOf("K") >= 0;
    pos.c.Q = cast.indexOf("Q") >= 0;
    pos.c.k = cast.indexOf("k") >= 0;
    pos.c.q = cast.indexOf("q") >= 0;
    pos.ep = parts[3] && parts[3] !== "-" ? nameToSq(parts[3]) : -1;
    pos.half = parseInt(parts[4], 10) || 0;
    pos.full = parseInt(parts[5], 10) || 1;
    return pos;
  }

  function toFEN(pos) {
    var out = "";
    for (var r = 7; r >= 0; r--) {
      var gap = 0;
      for (var f = 0; f < 8; f++) {
        var p = pos.b[r * 8 + f];
        if (p) {
          if (gap) { out += gap; gap = 0; }
          out += p;
        } else {
          gap += 1;
        }
      }
      if (gap) out += gap;
      if (r > 0) out += "/";
    }
    var cast = (pos.c.K ? "K" : "") + (pos.c.Q ? "Q" : "") + (pos.c.k ? "k" : "") + (pos.c.q ? "q" : "");
    return out + " " + pos.t + " " + (cast || "-") + " " + (pos.ep >= 0 ? sqName(pos.ep) : "-") +
      " " + pos.half + " " + pos.full;
  }

  function clone(pos) {
    return {
      b: pos.b.slice(),
      t: pos.t,
      c: { K: pos.c.K, Q: pos.c.Q, k: pos.c.k, q: pos.c.q },
      ep: pos.ep,
      half: pos.half,
      full: pos.full
    };
  }

  // A position's identity for repetition: the pieces, whose turn it is, and the
  // rights that still change what is legal. The half-move clock is not part of
  // it, which is what FIDE means by "the same position".
  function key(pos) {
    var s = "";
    for (var i = 0; i < 64; i++) s += pos.b[i] || ".";
    return s + pos.t + (pos.c.K ? "K" : "") + (pos.c.Q ? "Q" : "") +
      (pos.c.k ? "k" : "") + (pos.c.q ? "q" : "") + (pos.ep >= 0 ? pos.ep : "-");
  }

  function kingSquare(pos, color) {
    var target = color === "w" ? "K" : "k";
    for (var i = 0; i < 64; i++) if (pos.b[i] === target) return i;
    return -1;
  }

  // Is `sq` attacked by the side `by`? A square with no king is treated as
  // unattacked, which only happens in a test position, never in a real game.
  function attacked(pos, sq, by) {
    if (sq < 0) return false;
    var b = pos.b;
    var f = fileOf(sq), r = rankOf(sq);
    var i, df, dr, tf, tr, s, p;

    // Pawns: a white pawn attacks upward, so it stands one rank below the square.
    var pawn = by === "w" ? "P" : "p";
    var pr = by === "w" ? r - 1 : r + 1;
    for (i = -1; i <= 1; i += 2) {
      tf = f + i;
      if (onBoard(tf, pr) && b[pr * 8 + tf] === pawn) return true;
    }

    // Knights.
    var knight = by === "w" ? "N" : "n";
    for (i = 0; i < KNIGHT_D.length; i++) {
      tf = f + KNIGHT_D[i][0];
      tr = r + KNIGHT_D[i][1];
      if (onBoard(tf, tr) && b[tr * 8 + tf] === knight) return true;
    }

    // The enemy king.
    var king = by === "w" ? "K" : "k";
    for (i = 0; i < KING_D.length; i++) {
      tf = f + KING_D[i][0];
      tr = r + KING_D[i][1];
      if (onBoard(tf, tr) && b[tr * 8 + tf] === king) return true;
    }

    // Sliders. A queen counts as both a rook and a bishop.
    var rook = by === "w" ? "R" : "r";
    var bishop = by === "w" ? "B" : "b";
    var queen = by === "w" ? "Q" : "q";

    for (i = 0; i < ORTH.length; i++) {
      df = ORTH[i][0]; dr = ORTH[i][1];
      tf = f + df; tr = r + dr;
      while (onBoard(tf, tr)) {
        p = b[tr * 8 + tf];
        if (p) {
          if (p === rook || p === queen) return true;
          break;
        }
        tf += df; tr += dr;
      }
    }
    for (i = 0; i < DIAG.length; i++) {
      df = DIAG[i][0]; dr = DIAG[i][1];
      tf = f + df; tr = r + dr;
      while (onBoard(tf, tr)) {
        p = b[tr * 8 + tf];
        if (p) {
          if (p === bishop || p === queen) return true;
          break;
        }
        tf += df; tr += dr;
      }
    }
    return false;
  }

  function inCheck(pos, color) {
    var k = kingSquare(pos, color);
    if (k < 0) return false;
    return attacked(pos, k, color === "w" ? "b" : "w");
  }

  function addMove(list, f, t, piece, cap, promo, flags) {
    list.push({ f: f, t: t, p: piece, cap: cap || null, promo: promo || null, flags: flags || null });
  }

  // Every move that follows the movement rules. Some of them leave the own king
  // in check; legalMoves() removes those.
  function pseudoMoves(pos) {
    var out = [];
    var b = pos.b;
    var white = pos.t === "w";
    var me = white ? "w" : "b";
    for (var sq = 0; sq < 64; sq++) {
      var p = b[sq];
      if (!p || isWhite(p) !== white) continue;
      var f = fileOf(sq), r = rankOf(sq);
      var type = p.toUpperCase();
      var i, tf, tr, ts, target;

      if (type === "P") {
        var dir = white ? 1 : -1;
        var lastRank = white ? 7 : 0;
        var startRank = white ? 1 : 6;
        tr = r + dir;
        if (onBoard(f, tr)) {
          ts = tr * 8 + f;
          if (!b[ts]) {
            if (tr === lastRank) {
              addMove(out, sq, ts, p, null, "Q");
              addMove(out, sq, ts, p, null, "R");
              addMove(out, sq, ts, p, null, "B");
              addMove(out, sq, ts, p, null, "N");
            } else {
              addMove(out, sq, ts, p, null, null);
              if (r === startRank) {
                var t2 = (r + 2 * dir) * 8 + f;
                if (!b[t2]) addMove(out, sq, t2, p, null, null, "double");
              }
            }
          }
          for (i = -1; i <= 1; i += 2) {
            tf = f + i;
            if (!onBoard(tf, tr)) continue;
            ts = tr * 8 + tf;
            target = b[ts];
            if (target && isWhite(target) !== white) {
              if (tr === lastRank) {
                addMove(out, sq, ts, p, target, "Q");
                addMove(out, sq, ts, p, target, "R");
                addMove(out, sq, ts, p, target, "B");
                addMove(out, sq, ts, p, target, "N");
              } else {
                addMove(out, sq, ts, p, target, null);
              }
            } else if (!target && ts === pos.ep) {
              addMove(out, sq, ts, p, white ? "p" : "P", null, "ep");
            }
          }
        }
        continue;
      }

      if (type === "N" || type === "K") {
        var dirs = type === "N" ? KNIGHT_D : KING_D;
        for (i = 0; i < dirs.length; i++) {
          tf = f + dirs[i][0];
          tr = r + dirs[i][1];
          if (!onBoard(tf, tr)) continue;
          ts = tr * 8 + tf;
          target = b[ts];
          if (target && isWhite(target) === white) continue;
          addMove(out, sq, ts, p, target, null);
        }
        continue;
      }

      var rays = type === "B" ? DIAG : (type === "R" ? ORTH : KING_D);
      for (i = 0; i < rays.length; i++) {
        tf = f + rays[i][0];
        tr = r + rays[i][1];
        while (onBoard(tf, tr)) {
          ts = tr * 8 + tf;
          target = b[ts];
          if (target) {
            if (isWhite(target) !== white) addMove(out, sq, ts, p, target, null);
            break;
          }
          addMove(out, sq, ts, p, null, null);
          tf += rays[i][0];
          tr += rays[i][1];
        }
      }
    }

    // Castling: the king is not in check, it does not pass through an attacked
    // square, the squares between are empty, and the right has not been lost.
    var enemy = white ? "b" : "w";
    if (white && b[4] === "K") {
      if (pos.c.K && b[5] === null && b[6] === null && b[7] === "R" &&
          !attacked(pos, 4, enemy) && !attacked(pos, 5, enemy) && !attacked(pos, 6, enemy)) {
        addMove(out, 4, 6, "K", null, null, "castle");
      }
      if (pos.c.Q && b[3] === null && b[2] === null && b[1] === null && b[0] === "R" &&
          !attacked(pos, 4, enemy) && !attacked(pos, 3, enemy) && !attacked(pos, 2, enemy)) {
        addMove(out, 4, 2, "K", null, null, "castle");
      }
    } else if (!white && b[60] === "k") {
      if (pos.c.k && b[61] === null && b[62] === null && b[63] === "r" &&
          !attacked(pos, 60, enemy) && !attacked(pos, 61, enemy) && !attacked(pos, 62, enemy)) {
        addMove(out, 60, 62, "k", null, null, "castle");
      }
      if (pos.c.q && b[59] === null && b[58] === null && b[57] === null && b[56] === "r" &&
          !attacked(pos, 60, enemy) && !attacked(pos, 59, enemy) && !attacked(pos, 58, enemy)) {
        addMove(out, 60, 58, "k", null, null, "castle");
      }
    }
    return out;
  }

  function apply(pos, move) {
    var next = clone(pos);
    var b = next.b;
    var p = b[move.f];
    var white = isWhite(p);
    b[move.f] = null;
    b[move.t] = move.promo ? (white ? move.promo : move.promo.toLowerCase()) : p;

    if (move.flags === "ep") {
      // The captured pawn stands behind the square the capturing pawn lands on.
      b[move.t + (white ? -8 : 8)] = null;
    }
    if (move.flags === "castle") {
      if (move.t === 6) { b[5] = b[7]; b[7] = null; }
      else if (move.t === 2) { b[3] = b[0]; b[0] = null; }
      else if (move.t === 62) { b[61] = b[63]; b[63] = null; }
      else if (move.t === 58) { b[59] = b[56]; b[56] = null; }
    }

    // Rights: the king moving ends both, a rook leaving its corner ends one,
    // and a capture on a corner ends the opponent's.
    if (p === "K") { next.c.K = false; next.c.Q = false; }
    if (p === "k") { next.c.k = false; next.c.q = false; }
    if (move.f === 0 || move.t === 0) next.c.Q = false;
    if (move.f === 7 || move.t === 7) next.c.K = false;
    if (move.f === 56 || move.t === 56) next.c.q = false;
    if (move.f === 63 || move.t === 63) next.c.k = false;

    next.ep = move.flags === "double" ? move.f + (white ? 8 : -8) : -1;
    next.half = (p.toUpperCase() === "P" || move.cap) ? 0 : pos.half + 1;
    next.full = pos.full + (white ? 0 : 1);
    next.t = white ? "b" : "w";
    return next;
  }

  function legalMoves(pos) {
    var moves = pseudoMoves(pos);
    var out = [];
    var me = pos.t;
    for (var i = 0; i < moves.length; i++) {
      var next = apply(pos, moves[i]);
      if (!inCheck(next, me)) out.push(moves[i]);
    }
    return out;
  }

  function movesFrom(pos, from) {
    var all = legalMoves(pos);
    var out = [];
    for (var i = 0; i < all.length; i++) if (all[i].f === from) out.push(all[i]);
    return out;
  }

  function hasPiece(pos, color, type) {
    var target = color === "w" ? type : type.toLowerCase();
    for (var i = 0; i < 64; i++) if (pos.b[i] === target) return true;
    return false;
  }

  function insufficientMaterial(pos) {
    var counts = { w: [], b: [] };
    for (var i = 0; i < 64; i++) {
      var p = pos.b[i];
      if (!p) continue;
      var t = p.toUpperCase();
      if (t === "K") continue;
      counts[isWhite(p) ? "w" : "b"].push({ t: t, light: ((fileOf(i) + rankOf(i)) % 2) === 1 });
    }
    var w = counts.w, b = counts.b;
    if (w.length === 0 && b.length === 0) return true;
    if (w.length === 1 && b.length === 0 && (w[0].t === "B" || w[0].t === "N")) return true;
    if (b.length === 1 && w.length === 0 && (b[0].t === "B" || b[0].t === "N")) return true;
    if (w.length === 1 && b.length === 1 && w[0].t === "B" && b[0].t === "B" && w[0].light === b[0].light) {
      return true;
    }
    return false;
  }

  // The state of the game after the position: playing, checkmate, stalemate or
  // a draw with its reason. `history` is the list of keys of every position
  // reached so far, oldest first, and must include this one.
  function status(pos, history) {
    var moves = legalMoves(pos);
    var check = inCheck(pos, pos.t);
    if (moves.length === 0) {
      return check ? { state: "checkmate", winner: pos.t === "w" ? "b" : "w", check: true }
                   : { state: "stalemate", check: false };
    }
    if (pos.half >= 100) return { state: "draw", reason: "fifty", check: check };
    if (insufficientMaterial(pos)) return { state: "draw", reason: "material", check: check };
    if (history && history.length) {
      var here = history[history.length - 1];
      var seen = 0;
      for (var i = 0; i < history.length; i++) if (history[i] === here) seen += 1;
      if (seen >= 3) return { state: "draw", reason: "repetition", check: check };
    }
    return { state: "playing", check: check };
  }

  function uci(move) {
    return sqName(move.f) + sqName(move.t) + (move.promo ? move.promo.toLowerCase() : "");
  }

  function findMove(pos, from, to, promo) {
    var all = legalMoves(pos);
    var fallback = null;
    for (var i = 0; i < all.length; i++) {
      var m = all[i];
      if (m.f !== from || m.t !== to) continue;
      if (!m.promo) return m;
      if (promo && m.promo === promo.toUpperCase()) return m;
      if (!fallback) fallback = m;
    }
    return fallback;
  }

  function fromUci(pos, text) {
    if (!text || text.length < 4) return null;
    var f = nameToSq(text.slice(0, 2));
    var t = nameToSq(text.slice(2, 4));
    if (f < 0 || t < 0) return null;
    return findMove(pos, f, t, text.charAt(4) ? text.charAt(4).toUpperCase() : null);
  }

  function disambiguation(pos, move) {
    var all = legalMoves(pos);
    var others = [];
    for (var i = 0; i < all.length; i++) {
      var m = all[i];
      if (m.t !== move.t || m.f === move.f) continue;
      if (String(pos.b[m.f]).toUpperCase() !== String(pos.b[move.f]).toUpperCase()) continue;
      others.push(m);
    }
    if (!others.length) return "";
    var sameFile = false, sameRank = false;
    for (var j = 0; j < others.length; j++) {
      if (fileOf(others[j].f) === fileOf(move.f)) sameFile = true;
      if (rankOf(others[j].f) === rankOf(move.f)) sameRank = true;
    }
    if (!sameFile) return "abcdefgh".charAt(fileOf(move.f));
    if (!sameRank) return String(rankOf(move.f) + 1);
    return sqName(move.f);
  }

  function san(pos, move) {
    var piece = pos.b[move.f];
    var out;
    if (move.flags === "castle") {
      out = move.t === 6 || move.t === 62 ? "O-O" : "O-O-O";
    } else if (String(piece).toUpperCase() === "P") {
      out = (move.cap ? "abcdefgh".charAt(fileOf(move.f)) + "x" : "") + sqName(move.t);
      if (move.promo) out += "=" + move.promo;
    } else {
      out = String(piece).toUpperCase() + disambiguation(pos, move) +
        (move.cap ? "x" : "") + sqName(move.t);
    }
    var next = apply(pos, move);
    if (inCheck(next, next.t)) out += legalMoves(next).length ? "+" : "#";
    return out;
  }

  function perft(pos, depth) {
    if (depth <= 0) return 1;
    var moves = legalMoves(pos);
    if (depth === 1) return moves.length;
    var total = 0;
    for (var i = 0; i < moves.length; i++) total += perft(apply(pos, moves[i]), depth - 1);
    return total;
  }

  // ---------------------------------------------------------------------
  // The computer opponent.
  //
  // Small on purpose: material, where the pieces stand, and a short look
  // ahead that always searches captures first. Every search is given a wall
  // clock budget, so it answers in the same time on a slow phone as on a fast
  // one: it stops deepening when the budget is gone and plays what it has.
  // ---------------------------------------------------------------------

  var VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };

  var PST = {
    P: [0, 0, 0, 0, 0, 0, 0, 0,
        5, 10, 10, -20, -20, 10, 10, 5,
        5, -5, -10, 0, 0, -10, -5, 5,
        0, 0, 0, 20, 20, 0, 0, 0,
        5, 5, 10, 25, 25, 10, 5, 5,
        10, 10, 20, 30, 30, 20, 10, 10,
        50, 50, 50, 50, 50, 50, 50, 50,
        0, 0, 0, 0, 0, 0, 0, 0],
    N: [-50, -40, -30, -30, -30, -30, -40, -50,
        -40, -20, 0, 5, 5, 0, -20, -40,
        -30, 5, 10, 15, 15, 10, 5, -30,
        -30, 0, 15, 20, 20, 15, 0, -30,
        -30, 5, 15, 20, 20, 15, 5, -30,
        -30, 0, 10, 15, 15, 10, 0, -30,
        -40, -20, 0, 0, 0, 0, -20, -40,
        -50, -40, -30, -30, -30, -30, -40, -50],
    B: [-20, -10, -10, -10, -10, -10, -10, -20,
        -10, 5, 0, 0, 0, 0, 5, -10,
        -10, 10, 10, 10, 10, 10, 10, -10,
        -10, 0, 10, 10, 10, 10, 0, -10,
        -10, 5, 5, 10, 10, 5, 5, -10,
        -10, 0, 5, 10, 10, 5, 0, -10,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -20, -10, -10, -10, -10, -10, -10, -20],
    R: [0, 0, 0, 5, 5, 0, 0, 0,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        5, 10, 10, 10, 10, 10, 10, 5,
        0, 0, 0, 0, 0, 0, 0, 0],
    Q: [-20, -10, -10, -5, -5, -10, -10, -20,
        -10, 0, 5, 0, 0, 0, 0, -10,
        -10, 5, 5, 5, 5, 5, 0, -10,
        0, 0, 5, 5, 5, 5, 0, -5,
        -5, 0, 5, 5, 5, 5, 0, -5,
        -10, 0, 5, 5, 5, 5, 0, -10,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -20, -10, -10, -5, -5, -10, -10, -20],
    K: [20, 30, 10, 0, 0, 10, 30, 20,
        20, 20, 0, 0, 0, 0, 20, 20,
        -10, -20, -20, -20, -20, -20, -20, -10,
        -20, -30, -30, -40, -40, -30, -30, -20,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30],
    KE: [0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 10, 10, 10, 10, 0, 0,
        0, 20, 30, 10, 10, 30, 20, 0]
  };

  // Value of the position for the side to move, in centipawns.
  function evaluate(pos) {
    var score = 0;
    var pieces = 0;
    var i, p, t;
    for (i = 0; i < 64; i++) {
      p = pos.b[i];
      if (!p) continue;
      if (String(p).toUpperCase() !== "K" && String(p).toUpperCase() !== "P") pieces += 1;
    }
    var endgame = pieces <= 6;
    for (i = 0; i < 64; i++) {
      p = pos.b[i];
      if (!p) continue;
      t = String(p).toUpperCase();
      var white = isWhite(p);
      var idx = white ? i : (7 - rankOf(i)) * 8 + fileOf(i);
      var v = VALUE[t];
      if (t === "K") {
        v = 0;
        v += endgame ? PST.KE[idx] : PST.K[idx];
      } else {
        v += PST[t][idx];
      }
      score += white ? v : -v;
    }
    return pos.t === "w" ? score : -score;
  }

  function moveScore(pos, move) {
    var s = 0;
    if (move.cap) {
      s += 10 * VALUE[String(move.cap).toUpperCase()] - VALUE[String(pos.b[move.f]).toUpperCase()];
    }
    if (move.promo) s += VALUE[move.promo] - VALUE.P;
    if (move.flags === "castle") s += 40;
    return s;
  }

  function orderMoves(pos, moves) {
    var scored = [];
    for (var i = 0; i < moves.length; i++) scored.push({ m: moves[i], s: moveScore(pos, moves[i]) });
    scored.sort(function (a, b) { return b.s - a.s; });
    var out = [];
    for (var j = 0; j < scored.length; j++) out.push(scored[j].m);
    return out;
  }

  function makeSearch() {
    var nodes = 0;
    var deadline = 0;
    var aborted = false;

    function timeUp() {
      if (aborted) return true;
      if ((nodes & 511) === 0 && Date.now() > deadline) aborted = true;
      return aborted;
    }

    function quiesce(pos, alpha, beta, depth) {
      nodes += 1;
      if (timeUp()) return alpha;
      var stand = evaluate(pos);
      if (depth === 0) return stand;
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      var moves = legalMoves(pos);
      var caps = [];
      for (var i = 0; i < moves.length; i++) {
        if (moves[i].cap || moves[i].promo) caps.push(moves[i]);
      }
      caps = orderMoves(pos, caps);
      for (var j = 0; j < caps.length; j++) {
        var score = -quiesce(apply(pos, caps[j]), -beta, -alpha, depth - 1);
        if (aborted) return alpha;
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    function negamax(pos, depth, alpha, beta, ply) {
      nodes += 1;
      if (timeUp()) return alpha;
      var moves = legalMoves(pos);
      if (moves.length === 0) {
        return inCheck(pos, pos.t) ? -100000 + ply : 0;
      }
      if (depth === 0) return quiesce(pos, alpha, beta, 2);
      moves = orderMoves(pos, moves);
      for (var i = 0; i < moves.length; i++) {
        var score = -negamax(apply(pos, moves[i]), depth - 1, -beta, -alpha, ply + 1);
        if (aborted) return alpha;
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    return {
      // The best move for the side to move, or null when there is none.
      run: function (pos, opts) {
        var budget = Math.max(20, (opts && opts.ms) || 400);
        var maxDepth = Math.max(1, (opts && opts.depth) || 3);
        var noise = (opts && opts.noise) || 0;
        deadline = Date.now() + budget;
        nodes = 0;
        aborted = false;
        var rootMoves = legalMoves(pos);
        if (!rootMoves.length) return { move: null, score: 0, nodes: 0, depth: 0 };
        rootMoves = orderMoves(pos, rootMoves);
        var best = rootMoves[0];
        var bestScore = -Infinity;
        var done = 0;
        for (var d = 1; d <= maxDepth; d++) {
          var alpha = -Infinity;
          var localBest = null, localScore = -Infinity;
          var scored = [];
          for (var i = 0; i < rootMoves.length; i++) {
            // A full window on the first move, then only moves that beat what
            // has been found are searched deeply. That keeps the score of the
            // best move exact, which is all the choice below needs.
            var score = -negamax(apply(pos, rootMoves[i]), d - 1, -Infinity, -alpha, 1);
            if (aborted) break;
            scored.push({ m: rootMoves[i], s: score });
            if (score > localScore) { localScore = score; localBest = rootMoves[i]; }
            if (score > alpha) alpha = score;
          }
          if (!localBest) break;
          // Re-order the root so the best move is searched first next time.
          var rest = [];
          for (var k = 0; k < scored.length; k++) if (scored[k].m !== localBest) rest.push(scored[k]);
          rest.sort(function (a, b) { return b.s - a.s; });
          rootMoves = [localBest];
          for (var r = 0; r < rest.length; r++) rootMoves.push(rest[r].m);
          best = localBest;
          bestScore = localScore;
          done = d;
          if (aborted) break;
          if (Math.abs(localScore) > 90000) break;
        }

        // A weak level should not play the same way twice: it may pick any move
        // that is genuinely almost as good as the best one. Those scores have
        // to be re-searched with a full window, because the ones collected
        // above are cut-off bounds and not comparable.
        if (noise > 0 && done > 0 && !aborted) {
          var cand = rootMoves.slice(0, Math.min(5, rootMoves.length));
          var exact = [];
          for (var c = 0; c < cand.length; c++) {
            var value = -negamax(apply(pos, cand[c]), done - 1, -Infinity, Infinity, 1);
            if (aborted) break;
            exact.push({ m: cand[c], s: value });
          }
          if (exact.length) {
            var exactBest = exact[0].s;
            for (var e = 1; e < exact.length; e++) if (exact[e].s > exactBest) exactBest = exact[e].s;
            var pool = [];
            for (var q = 0; q < exact.length; q++) {
              if (exact[q].s >= exactBest - noise) pool.push(exact[q].m);
            }
            best = pool[Math.floor(Math.random() * pool.length)];
            bestScore = exactBest;
          }
        }
        return { move: best, score: bestScore, nodes: nodes, depth: done };
      }
    };
  }

  var LEVELS = {
    easy: { depth: 2, ms: 120, noise: 90 },
    medium: { depth: 3, ms: 320, noise: 25 },
    hard: { depth: 4, ms: 700, noise: 0 }
  };

  function bestMove(pos, level) {
    var conf = LEVELS[level] || LEVELS.medium;
    return makeSearch().run(pos, conf);
  }

  var API = {
    START_FEN: START_FEN,
    LEVELS: LEVELS,
    parseFEN: parseFEN,
    toFEN: toFEN,
    initial: function () { return parseFEN(START_FEN); },
    clone: clone,
    key: key,
    sqName: sqName,
    nameToSq: nameToSq,
    fileOf: fileOf,
    rankOf: rankOf,
    isWhite: isWhite,
    colorOf: colorOf,
    kingSquare: kingSquare,
    attacked: attacked,
    inCheck: inCheck,
    pseudoMoves: pseudoMoves,
    legalMoves: legalMoves,
    movesFrom: movesFrom,
    apply: apply,
    status: status,
    san: san,
    uci: uci,
    findMove: findMove,
    fromUci: fromUci,
    perft: perft,
    evaluate: evaluate,
    bestMove: bestMove,
    insufficientMaterial: insufficientMaterial
  };

  root.Chess = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof self !== "undefined" ? self : this);

