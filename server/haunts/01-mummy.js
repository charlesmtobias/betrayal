// Haunt 1, The Mummy Walks. The traitor is the haunt revealer.
// The Mummy wants to bring the Girl, and the Ring or the Holy Symbol, to its Sarcophagus. The heroes learn its
// name, then a spell from the Book, then banish it in Sanity combat.
// game.mummy = { girlPlaced, nameTurn, spell, tried: { playerId: turnNumber } }
const NAME_ROOMS = { research_laboratory: "Search the archaeologists' notes", library: "Look up the Mummy's history" };
const TREASURES  = ['omen_ring', 'omen_holy_symbol'];
const NEED = 6, GIRL_DISTANCE = 5;

module.exports = (api) => {
  const { addLog, addMonster, askChoice, busy, cardName, tileAt, findTileObj, roomsNextTo, sameTile, sameRoom, loseItem, gainItem, actItem,
    actError, handError, inDeck, placeCompanion, endGame, saveGame } = api;
  const mummyOf = (game) => game.monsters.find(m => m.kind === 'Mummy');
  const heroes  = (game) => game.players.filter(p => !p.isTraitor);

  // Rooms on the floor where the haunt was revealed, 5 or more steps from the Mummy, or else the farthest ones
  function girlRooms(game) {
    const start = tileAt(game, mummyOf(game).position), steps = new Map([[start, 0]]), queue = [start];
    for (const tile of queue) for (const next of roomsNextTo(game, tile)) if (!steps.has(next)) {
      steps.set(next, steps.get(tile) + 1);
      queue.push(next);
    }
    const rooms = Object.values(game.board[game.hauntFloor]).filter(t => steps.has(t) && t.tileId !== 'coal_chute');
    const far = rooms.filter(t => steps.get(t) >= GIRL_DISTANCE), most = Math.max(...rooms.map(t => steps.get(t)));
    return far.length ? far : rooms.filter(t => steps.get(t) === most);
  }
  function placeGirl(game, tileId) {
    game.mummy.girlPlaced = true;
    placeCompanion(game, 'omen_girl', findTileObj(game, tileId));
    addLog(game, `The Girl is lost in the ${findTileObj(game, tileId).tileDef.name}.`);
  }

  const canTry   = (game, player) => !player.isTraitor && game.mummy.tried[player.id] !== game.turnNumber;
  const hasBook  = (game, player) => heroes(game).some(p => p.status === 'alive' && p.items.includes('omen_book') && (p === player || sameRoom(p, player)));
  const canBanish = (game, player) => game.mummy.spell && canTry(game, player) && hasBook(game, player);

  return {
    setup(game, traitor) {
      const room = tileAt(game, traitor.position);
      game.mummy = { girlPlaced: false, nameTurn: null, spell: false, tried: {} };
      addMonster(game, { kind: 'Mummy', name: 'The Mummy', stats: { speed: 3, might: 8, sanity: 5 }, position: traitor.position,
        items: [], custody: ['omen_girl'], immune: ['speed'], damageOrder: ['speed', 'might'], mustAttack: true, passageOn: 1 });
      game.hauntTokens = [{ id: 'sarcophagus', icon: '⚰️', name: 'Sarcophagus', tileId: room.tileId }];
      addLog(game, `The Mummy rises from a Sarcophagus in the ${room.tileDef.name}.`);
      const holder = game.players.find(p => p.items.includes('omen_girl'));
      if (holder) loseItem(game, holder, 'omen_girl');
      const i = game.decks.omen.indexOf('omen_girl');
      if (i >= 0) game.decks.omen.splice(i, 1);
    },

    guide: {
      traitor: {
        goal: 'Bring the Girl, and either the Ring or the Holy Symbol, to the Sarcophagus in the hands of the Mummy. You also win if every hero dies.',
        text: [
          'You move the Mummy after each of your own turns. Speed 3, Might 8, Sanity 5. Speed attacks such as the Revolver and Dynamite do nothing to it.',
          'If it rolls 0 or 1 for movement, it can use a secret passage to reach any room in the house.',
          'It must attack if an explorer is in its room. Its attacks lower Speed to the lowest number first, then Might.',
          'If its attack wins by 2 or more, it can take an item, or the Girl, instead of doing damage.',
          'It can pick up items, and it takes the Girl when it enters her room. In the same room, you can hand it your items or the Girl. Stunned, it drops its items but keeps the Girl.',
          'If nobody has found the Ring or the Holy Symbol, you take one of them the next time you discover a room with an omen symbol.',
        ],
      },
      hero: {
        goal: 'Banish the Mummy before it brings the Girl, and the Ring or the Holy Symbol, to its Sarcophagus.',
        text: [
          'Each hero can try one of these steps a turn:',
          '1. Learn its true name: a Knowledge roll of 6+ in the room with the Sarcophagus, the Research Laboratory or the Library.',
          '2. On a later turn, whoever has the Book finds the spell in it: a Knowledge roll of 6+.',
          '3. Bring the Book to the Mummy. Any hero in that room can then attack it with Sanity. Win, and it is gone for good.',
          "If nobody has found the Book, the next hero to discover a room with an omen symbol takes it.",
          'Any other way of beating the Mummy only stuns it. Speed attacks such as the Revolver and Dynamite do nothing to it.',
          'The Girl is lost somewhere in the house. Whoever enters her room takes her along.',
        ],
      },
    },

    // Runs on every broadcast
    check(game) {
      const mummy = mummyOf(game), has = (id) => mummy.items.includes(id);
      if (heroes(game).every(p => p.status !== 'alive'))
        return endGame(game, 'traitor', 'No hero is left alive, and nobody can keep the Mummy from its bride.');
      if (has('omen_girl') && TREASURES.some(has) && tileAt(game, mummy.position).tileId === game.hauntTokens[0].tileId)
        return endGame(game, 'traitor', 'The Mummy is back at its Sarcophagus with its bride and its treasure. The wedding can begin.');
      if (game.mummy.girlPlaced || busy(game)) return;
      const rooms = girlRooms(game);
      if (rooms.length === 1) placeGirl(game, rooms[0].tileId);
      else askChoice(game, game.players.find(p => p.isTraitor), 'The Girl has run from you. Which room is she lost in?',
        rooms.map(t => ({ id: t.tileId, label: t.tileDef.name })), { kind: 'haunt' });
      saveGame(game);
    },
    chosen: (game, player, action, tileId) => placeGirl(game, tileId),

    // Cards this explorer takes from the omen stack instead of drawing. More than one: they choose.
    omenSearch(game, player) {
      if (!player.isTraitor) return inDeck(game, 'omen_book') ? ['omen_book'] : [];
      return TREASURES.every(id => inDeck(game, id)) ? TREASURES : [];
    },

    // What an explorer can do on their turn, besides the usual
    actions(game, player) {
      const room = tileAt(game, player.position)?.tileId, { nameTurn, spell } = game.mummy, list = [];
      if (player.isTraitor) {
        const mummy = mummyOf(game);
        if (mummy.stunned || !sameTile(player, mummy)) return [];
        return player.items.filter(id => id === 'omen_girl' || !handError(game, id)).map(id => ({ id: `give:${id}`, label: `Give the ${cardName(id)} to the Mummy` }));
      }
      if (!canTry(game, player)) return [];
      const where = room === game.hauntTokens[0].tileId ? 'Study the hieroglyphs on the Sarcophagus' : NAME_ROOMS[room];
      if (nameTurn === null && where) list.push({ id: 'name', label: where, stat: 'knowledge', need: NEED });
      if (nameTurn !== null && nameTurn < game.turnNumber && !spell && player.items.includes('omen_book') && !actError(game, 'omen_book'))
        list.push({ id: 'spell', label: 'Look for the spell in the Book', stat: 'knowledge', need: NEED });
      return list;
    },
    act(game, player, id) {
      if (id.startsWith('give:')) {
        const item = id.slice(5);
        actItem(game, item, 'gave away');
        loseItem(game, player, item);
        gainItem(game, mummyOf(game), item);
        return addLog(game, `${player.name} gives the ${cardName(item)} to the Mummy.`);
      }
      game.mummy.tried[player.id] = game.turnNumber;
      if (id === 'spell') actItem(game, 'omen_book', 'used');
      game.pendingSequence = { type: 'haunt_step', step: 'roll', playerId: player.id, act: id, stat: 'knowledge', target: NEED, icon: '📜',
        title: id === 'name' ? "The Mummy's true name" : 'The banishing spell' };
    },
    rolled(game, player, seq, passed) {
      if (seq.act === 'name') {
        if (passed) game.mummy.nameTurn = game.turnNumber;
        return passed ? `${player.name} learns the Mummy's true name.` : `${player.name} finds nothing.`;
      }
      if (passed) game.mummy.spell = true;
      return passed ? `${player.name} finds the spell that banishes the Mummy.` : `${player.name} can't find the spell.`;
    },

    // Extra ways to attack this foe, and whether an attack completes the spell (the Ring also attacks with Sanity)
    attackWays: (game, player, foe) => foe.kind === 'Mummy' && canBanish(game, player)
      ? { spell: { stat: 'sanity', add: 0, label: 'Speak the banishing spell', cost: 'banishes it if you win; mental damage if you lose' } } : {},
    isSpell(game, player, foe, stat) {
      if (foe.kind !== 'Mummy' || stat !== 'sanity' || !canBanish(game, player)) return false;
      game.mummy.tried[player.id] = game.turnNumber;
      return true;
    },
    spellWon(game, player) {
      endGame(game, 'heroes', `${player.name} speaks the Mummy's true name, and it crumbles to dust.`);
      return 'The Mummy is banished!';
    },
  };
};
