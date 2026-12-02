// Openings Academy catalogue. Entry shape:
//  { id, name, eco, side: 'white'|'black', kind: 'opening'|'gambit', level, start, summary, ideas[], plans{white[],black[]},
//    pros[], cons[], main{line, notes[[ply,text]]}, variations[{name,line,comment}], traps[{name,victim,line,comment}],
//    mistakes[], quiz[{q,options,answer,why}] (+ gambits: compensation, accept[], decline[]) }
import { E4_OPENINGS } from './academy/openings-e4.js';
import { D4_OPENINGS } from './academy/openings-d4.js';
import { GAMBITS } from './academy/gambits.js';
import { E4_WHITE_GAMBITS } from './academy/gambits-e4-white.js';
import { E4_BLACK_GAMBITS } from './academy/gambits-e4-black.js';
import { E4_OTHER_GAMBITS } from './academy/gambits-e4-other.js';
import { D4_FLANK_GAMBITS } from './academy/gambits-d4-flank.js';
import { withQuizzes } from './academy/gambit-kit.js';

const MORE_GAMBITS = withQuizzes([...E4_WHITE_GAMBITS, ...E4_BLACK_GAMBITS, ...E4_OTHER_GAMBITS, ...D4_FLANK_GAMBITS]);
export const ACADEMY = [...E4_OPENINGS, ...D4_OPENINGS, ...GAMBITS, ...MORE_GAMBITS];
export const academyById = id => ACADEMY.find(entry => entry.id === id);

/** "1. e4 e5 2. Nf3" -> ["e4", "e5", "Nf3"] */
export const parseLine = line => line.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean);
