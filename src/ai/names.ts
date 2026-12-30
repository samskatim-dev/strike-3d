/** Local names for the bots, in the order they are handed out. The Arabic
 *  spelling is in the Arabic dictionary, so the game's language picks it. */
const BOT_NAMES = ['Abu Ali', 'Zain', 'Rami', 'Hamza', 'Khaled', 'Samer', 'Jad', 'Karim', 'Nour', 'Fadi', 'Marwan', 'Walid']

let seq = 0

/** A name and a unique id for one bot. */
export function nextBotIdentity(): { id: string; name: string } {
  const index = seq++
  return { id: `local_bot_${index}`, name: BOT_NAMES[index % BOT_NAMES.length] }
}
