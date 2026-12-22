
/* Copyright (c) 2026 Nabil Twfiq. All rights reserved.
   The chess worker: the computer thinks here, not on the board's thread, so
   the page keeps scrolling and tapping while it looks ahead. */
importScripts("/games/chess/engine.js");

self.onmessage = function (ev) {
  var data = ev.data || {};
  if (!data.fen) return;
  var pos = Chess.parseFEN(data.fen);
  var result = Chess.bestMove(pos, data.level || "medium");
  self.postMessage({
    id: data.id,
    uci: result.move ? Chess.uci(result.move) : null,
    score: result.score,
    depth: result.depth,
    nodes: result.nodes
  });
};

