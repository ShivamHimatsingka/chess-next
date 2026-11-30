// Lesson curriculum. Each lesson is a list of steps:
//   info  {text, fen?, arrows?, marks?}         read and look at the board
//   find  {text, fen, squares}                  click the named square(s)
//   tap   {text, fen, from}                     click every square the piece on `from` can move to
//   move  {text, fen, ok | mate, hint?, why?}   play the right move (SAN, any listed answer)
//   seq   {text, fen?, side, moves}             play your side of a line; the opponent replies automatically
//   quiz  {text, options, answer, why}          multiple choice
// Positions marked "move" are checked against Stockfish by scripts/verify-lessons.mjs.

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const info = (text, fen = START, extra = {}) => ({ t: 'info', text, fen, ...extra });
const find = (text, fen, ...squares) => ({ t: 'find', text, fen, squares });
const tap = (text, fen, from) => ({ t: 'tap', text, fen, from });
const move = (text, fen, ok, extra = {}) => ({ t: 'move', text, fen, ok, ...extra });
const mate = (text, fen, extra = {}) => ({ t: 'move', text, fen, mate: true, ...extra });
const seq = (text, side, moves, fen = START) => ({ t: 'seq', text, fen, side, moves });
const quiz = (text, options, answer, why) => ({ t: 'quiz', text, options, answer, why });

export const COURSES = [
  {
    id: 'basics', title: 'Chess Basics', level: 'Beginner', icon: '♙', blurb: 'The board, how every piece moves, and the rules that decide a game.',
    lessons: [
      { id: 'board', title: 'The board and the pieces', steps: [
        info('Chess is played on a board of 64 squares, 8 by 8, with light and dark squares alternating. Each player starts with 16 pieces: a king, a queen, two rooks, two bishops, two knights and eight pawns.'),
        info('Columns are called files (a–h) and rows are ranks (1–8). Every square has a name made from its file and rank — like e4, the square highlighted here.', START, { marks: ['e4'] }),
        find('Click the square e4.', START, 'e4'),
        find('White’s queen starts on her own colour. Click her square (d1).', START, 'd1'),
        find('Click the square h8, the far corner from White’s side.', START, 'h8'),
        quiz('How many squares are on a chessboard?', ['32', '64', '81'], 1, '8 files × 8 ranks = 64 squares.'),
      ] },
      { id: 'rook-bishop', title: 'Rooks and bishops', steps: [
        info('The rook moves any number of squares in a straight line: forwards, backwards or sideways. It cannot jump over other pieces.', '4k3/8/8/8/3R4/8/8/4K3 w - - 0 1', { arrows: [['d4', 'd8'], ['d4', 'a4'], ['d4', 'h4'], ['d4', 'd1']] }),
        tap('Click every square the rook can move to.', '4k3/8/8/8/3R4/8/8/4K3 w - - 0 1', 'd4'),
        info('The bishop moves any number of squares diagonally. A bishop always stays on the colour of square it started on.', '4k3/8/8/8/3B4/8/8/4K3 w - - 0 1', { arrows: [['d4', 'a1'], ['d4', 'h8'], ['d4', 'a7'], ['d4', 'g1']] }),
        tap('Click every square the bishop can move to.', '4k3/8/8/8/3B4/8/8/4K3 w - - 0 1', 'd4'),
        quiz('A bishop that starts on a light square…', ['can switch to dark squares by capturing', 'stays on light squares for the whole game', 'moves like a rook on dark squares'], 1, 'Diagonal moves never change the colour of the square, so a bishop is stuck on one colour.'),
      ] },
      { id: 'queen-king-knight', title: 'Queen, king and knight', steps: [
        info('The queen combines the rook and the bishop: any number of squares in a straight line or diagonally. She is the most powerful piece.', '4k3/8/8/8/3Q4/8/8/4K3 w - - 0 1'),
        tap('Click every square the queen can move to.', '4k3/8/8/8/3Q4/8/8/4K3 w - - 0 1', 'd4'),
        info('The king moves one square in any direction. He is the most important piece: if he is trapped, you lose.', '7k/8/8/8/3K4/8/8/8 w - - 0 1'),
        tap('Click every square the king can move to.', '7k/8/8/8/3K4/8/8/8 w - - 0 1', 'd4'),
        info('The knight moves in an “L”: two squares one way, then one square at right angles. It is the only piece that can jump over others.', '4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', { arrows: [['d4', 'e6'], ['d4', 'f5'], ['d4', 'f3'], ['d4', 'e2'], ['d4', 'c2'], ['d4', 'b3'], ['d4', 'b5'], ['d4', 'c6']] }),
        tap('Click every square the knight can move to.', '4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', 'd4'),
      ] },
      { id: 'pawns', title: 'Pawns', steps: [
        info('Pawns move forward one square. From their starting square they may move two. Unlike other pieces, they capture diagonally — one square forward and to the side.'),
        tap('This pawn is on its starting square. Click everywhere it can go.', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2'),
        tap('Now the pawn can capture. Click every square it can move to.', '4k3/8/8/3p1p2/4P3/8/8/4K3 w - - 0 1', 'e4'),
        move('A pawn that reaches the far rank is promoted — usually to a queen. Promote the pawn.', '8/P7/8/8/8/8/4k1K1/8 w - - 0 1', ['a8=Q'], { hint: 'Move the pawn from a7 to a8 and choose a queen.' }),
        quiz('How does a pawn capture?', ['Straight ahead', 'One square diagonally forward', 'Any number of squares diagonally'], 1, 'Pawns move straight but capture diagonally forward.'),
      ] },
      { id: 'check-mate', title: 'Check and checkmate', steps: [
        info('When a king is attacked, he is in check. You must always get out of check immediately. Here the rook attacks the black king.', '4k3/8/8/8/8/8/8/4RK2 b - - 0 1', { arrows: [['e1', 'e8', 3]] }),
        move('Black is in check. Move the king out of the rook’s line.', '4k3/8/8/8/8/8/8/4RK2 b - - 0 1', ['Kd8', 'Kf8', 'Kd7', 'Kf7'], { why: 'A king can escape check by moving away. You can also block or capture the attacker.' }),
        info('If a king is in check and nothing can stop it — no escape, no block, no capture — it is checkmate and the game is over.', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'),
        move('Checkmate in one move! The black king is trapped behind his own pawns.', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', ['Rd8#']),
        quiz('When is a king checkmated?', ['When it is in check and has no way out', 'When it cannot move at all', 'When it loses a pawn'], 0, 'Checkmate = in check with no escape, block or capture.'),
      ] },
      { id: 'special-moves', title: 'Castling and en passant', steps: [
        info('Castling moves your king two squares towards a rook, and the rook jumps to the other side of the king. It tucks the king away and activates the rook. You can only castle if neither piece has moved, nothing is in between, and the king is not in check or passing through check.', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'),
        move('Castle kingside (short): move the king two squares towards the h-rook.', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', ['O-O'], { hint: 'Drag the king from e1 to g1.', free: true }),
        move('Now castle queenside (long) with the other rook.', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', ['O-O-O'], { hint: 'Drag the king from e1 to c1.', free: true }),
        info('En passant: if an enemy pawn moves two squares and lands right beside your pawn, you may capture it as if it had moved only one square — but only immediately.', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', { arrows: [['e5', 'd6', 3]] }),
        move('Black just played …d7–d5. Capture it en passant.', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', ['exd6'], { hint: 'Move the e5 pawn to d6.', free: true }),
      ] },
      { id: 'draws', title: 'Ways a game can be drawn', steps: [
        info('Not every game has a winner. In this position Black is not in check, but has no legal move. That is called stalemate, and it is a draw.', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'),
        quiz('What is the difference between stalemate and checkmate?', ['None — both are wins', 'In stalemate the king is NOT in check but has no legal move: a draw', 'Stalemate means a player resigned'], 1, 'Checkmate needs check. Stalemate has no check, and ends in a draw.'),
        quiz('Which of these is also a draw?', ['The same position three times', 'One player has more pieces', 'The game goes past move 30'], 0, 'Threefold repetition is a draw. So is the 50-move rule (no capture or pawn move), insufficient material, and agreement.'),
        quiz('When you are winning, what should you watch out for?', ['Stalemating your opponent by accident', 'Moving the queen', 'Castling'], 0, 'If you leave the enemy king with no legal moves while not in check, you throw the win away.'),
      ] },
      { id: 'values', title: 'Piece values and trading', steps: [
        info('To judge trades, players give pieces a rough value in pawns: pawn 1, knight 3, bishop 3, rook 5, queen 9. The king has no value — he can never be traded.'),
        quiz('Which is worth more?', ['A rook', 'A bishop and a knight together', 'They are equal'], 1, 'Bishop + knight = 6 points, a rook is 5.'),
        move('Free material! The black queen is undefended. Take it.', '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', ['Rxd5'], { hint: 'Your rook sees the queen straight ahead on the d-file.' }),
        quiz('You can trade your rook (5) for the opponent’s bishop (3). Is that a good trade?', ['Yes, rooks are weaker', 'No — you lose about 2 points of material', 'It makes no difference'], 1, 'Giving up 5 to win 3 loses material (the “exchange”), unless you get something else in return.'),
      ] },
      { id: 'notation', title: 'Reading chess notation', steps: [
        info('Moves are written with a piece letter and the square it goes to: K king, Q queen, R rook, B bishop, N knight. Pawns have no letter. So Nf3 means a knight to f3, and e4 means a pawn to e4.'),
        info('An x means a capture (Bxc6), + means check, # means checkmate, O-O is castling kingside and O-O-O queenside, and = shows promotion (e8=Q).'),
        quiz('What does “Qxe5+” mean?', ['Queen captures on e5 and gives check', 'Queen moves to e5 and is captured', 'Queen castles'], 0, 'Q = queen, x = captures, e5 = the square, + = check.'),
        quiz('What does “O-O-O” mean?', ['Queenside castling', 'Kingside castling', 'Three captures'], 0, 'Long castling is written O-O-O, short castling O-O.'),
      ] },
    ],
  },
  {
    id: 'tactics', title: 'Tactics', level: 'Beginner → Intermediate', icon: '⚔', blurb: 'Forks, pins, skewers and mating patterns: the tricks that win material and games.',
    lessons: [
      { id: 'forks', title: 'Forks', steps: [
        info('A fork is a single move that attacks two or more enemy pieces at once. The opponent can only save one. Knights are famous for forking because their attacks are hard to see.', 'r3k3/8/4N3/8/8/8/PPP5/4K3 w - - 0 1', { arrows: [['e6', 'c7', 3]] }),
        move('Find the knight move that attacks the king and the rook at the same time.', 'r3k3/8/4N3/8/8/8/PPP5/4K3 w - - 0 1', ['Nc7+'], { hint: 'Look for a square that gives check and also hits a8.' }),
        move('Pawns fork too. Which pawn move attacks both the rook and the knight?', '4k3/8/8/3r1n2/8/4P3/8/4K3 w - - 0 1', ['e4'], { why: 'The pawn on e4 attacks d5 and f5 at once.' }),
        quiz('Why is a fork so strong?', ['It attacks two targets and the opponent can only deal with one', 'It checkmates immediately', 'It cannot be answered'], 0, 'A double attack wins material when the opponent cannot defend both targets.'),
      ] },
      { id: 'pins', title: 'Pins', steps: [
        info('A pin is when a piece cannot (or should not) move because a more valuable piece stands behind it. Here the black knight is pinned to its king by the rook — it is illegal for the knight to move.', '4k3/4n3/8/8/8/4R3/8/4K3 w - - 0 1', { arrows: [['e3', 'e7', 3]] }),
        move('The knight can’t move, so attack it again! Which pawn move attacks the pinned knight?', '4k3/4n3/8/3P4/8/4R3/8/4K3 w - - 0 1', ['d6'], { why: 'The pinned knight can’t run away. The pawn will take it next.' }),
        quiz('What is the difference between an absolute and a relative pin?', ['Absolute: the piece behind is the king, so moving is illegal. Relative: it is just a more valuable piece.', 'There is no difference', 'Absolute pins only happen to pawns'], 0, 'A piece pinned to the king cannot legally move at all.'),
      ] },
      { id: 'skewers', title: 'Skewers', steps: [
        info('A skewer is the reverse of a pin: a valuable piece is attacked and must move, exposing a piece behind it. Long-range pieces — rooks, bishops and queens — make skewers.', 'q7/8/8/k7/8/8/8/1R2K3 w - - 0 1', { arrows: [['b1', 'a1'], ['a1', 'a8', 3]] }),
        move('Check the king along the a-file so that, when he moves, you win the queen behind him.', 'q7/8/8/k7/8/8/8/1R2K3 w - - 0 1', ['Ra1+'], { why: 'After the king steps aside, Rxa8 wins the queen.' }),
        quiz('In a skewer, which piece is attacked first?', ['The more valuable one', 'The less valuable one', 'Always a pawn'], 0, 'The valuable piece must move, and then you capture what stands behind it.'),
      ] },
      { id: 'discovered', title: 'Discovered attacks', steps: [
        info('A discovered attack happens when you move one piece out of the way and uncover an attack by another. If the uncovered piece gives check, it is a discovered check — and the moving piece is free to do anything it wants.', '4k3/8/8/2q5/4N3/8/8/4R1K1 w - - 0 1', { arrows: [['e1', 'e8', 3]] }),
        move('The knight blocks the rook’s attack on the king. Move the knight so that it captures the queen — with check from the rook!', '4k3/8/8/2q5/4N3/8/8/4R1K1 w - - 0 1', ['Nxc5+'], { why: 'Black must answer the check, so you keep the queen you captured.' }),
      ] },
      { id: 'back-rank', title: 'Back-rank mate', steps: [
        info('When a king is boxed in by his own pawns on the back rank, a single rook or queen check can be checkmate. Giving the king an escape square (“luft”) with a pawn move prevents it.'),
        move('Checkmate in one: capture the defending rook.', '3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', ['Rxd8#'], { why: 'The black rook was the only piece that could stop Rd8. After Rxd8 the king cannot escape.' }),
        quiz('How do you protect your own king from a back-rank mate?', ['Make luft: move a pawn in front of the king', 'Move all your pawns forward', 'Trade queens'], 0, 'A pawn move such as h3 gives your king a flight square.'),
      ] },
      { id: 'mating-patterns', title: 'Mating patterns', steps: [
        info('Mating patterns repeat again and again. Learn the shapes and you will see them in your own games. First, a smothered mate: the king’s own pieces take away his squares, and a knight gives check.', '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1'),
        move('Find the knight move that smothers the king.', '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', ['Nf7#']),
        move('The ladder mate: two rooks take turns pushing the king to the edge. Deliver mate.', '7k/R7/8/8/8/8/8/1R4K1 w - - 0 1', ['Rb8#'], { why: 'One rook guards the 7th rank, the other checks on the 8th.' }),
        move('The “fool’s mate” — the fastest checkmate there is — after 1.f3 e5 2.g4. Black to move.', 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', ['Qh4#'], { why: 'White weakened the diagonal to the king with f3 and g4.' }),
        move('Scholar’s mate: White’s queen and bishop both aim at f7.', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', ['Qxf7#']),
        quiz('Which move would have stopped Scholar’s mate on move 3?', ['Defending f7 or attacking the queen, e.g. …g6 or …Qe7', 'Moving the a-pawn', 'Castling kingside'], 0, 'Always check what your opponent’s last move threatens.'),
      ] },
    ],
  },
  {
    id: 'strategy', title: 'Strategy', level: 'Intermediate', icon: '♞', blurb: 'The plans and principles that guide your moves when there is no tactic.',
    lessons: [
      { id: 'center', title: 'Control the center', steps: [
        info('The four central squares — d4, e4, d5 and e5 — are the most important on the board. Pieces placed there reach more of the board, and pawns there take space from your opponent.', START, { marks: ['d4', 'e4', 'd5', 'e5'] }),
        move('Choose a first move that fights for the center with a pawn.', START, ['e4', 'd4'], { why: '1.e4 and 1.d4 stake a claim to the center and open lines for your bishops and queen.' }),
        quiz('Why do players fight for the center?', ['Central pieces control more squares and can reach either wing quickly', 'The center has more points', 'Pawns cannot move on the edge'], 0, 'A knight on d4 attacks up to 8 squares; on a1 it attacks only 2.'),
      ] },
      { id: 'development', title: 'Develop your pieces', steps: [
        info('Development means bringing your knights and bishops off the back rank to active squares. Each move in the opening should bring a new piece into play and not move the same piece twice without a reason.'),
        move('White played 1.e4 and Black answered 1…e5. Develop a piece towards the center.', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', ['Nf3', 'Nc3', 'Bc4'], { why: 'Knights and bishops come out before the queen and rooks.' }),
        quiz('Which is a common opening mistake?', ['Bringing the queen out early so it can be chased', 'Developing a knight', 'Castling'], 0, 'An early queen can be attacked by minor pieces, and you lose time moving it again.'),
      ] },
      { id: 'king-safety', title: 'King safety and castling', steps: [
        info('In the opening and middlegame the king is safest tucked behind pawns in a corner. Castling does this and brings a rook toward the center in one move. Most games should castle in the first ten moves.'),
        move('White has developed the kingside pieces. Get the king to safety.', 'r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQK2R w KQkq - 0 6', ['O-O'], { hint: 'Castle kingside.', free: true }),
        quiz('Why is leaving your king in the center dangerous?', ['Open files and diagonals let enemy pieces attack him directly', 'Kings must stay on e1', 'It is a rule'], 0, 'When the center opens, an uncastled king becomes a target.'),
      ] },
      { id: 'pawn-structure', title: 'Pawn structure', steps: [
        info('A pawn island is a group of connected pawns. Fewer islands means a healthier structure. Here White has three pawn islands (a-, c- and f-files); each group must be defended separately.', '4k3/p1p2p2/8/8/8/8/P1P2P2/4K3 w - - 0 1'),
        info('Doubled pawns are two pawns of the same colour on one file. Isolated pawns have no friendly pawns on neighbouring files. A passed pawn has no enemy pawn in front of it or on adjacent files — it can run to promotion.', '4k3/8/8/3P4/8/8/8/4K3 w - - 0 1'),
        quiz('What separates two pawn islands?', ['An open file with no pawns of that colour', 'Two pawns on the same file', 'The king'], 0, 'Neighbouring pawns support each other; an empty file breaks the chain.'),
        quiz('Why are passed pawns dangerous?', ['No enemy pawn can stop them, so they can march toward promotion', 'They move two squares', 'They capture backwards'], 0, 'Only the opponent’s pieces can stop a passed pawn, so it ties them down.'),
      ] },
      { id: 'outposts', title: 'Outposts and weak squares', steps: [
        info('An outpost is a square deep in enemy territory that no enemy pawn can attack. A knight on an outpost is powerful: it cannot be driven away by a pawn. Here the knight on e5 sits on an outpost because Black has no d- or f-pawn to challenge it.', '4k3/pp3ppp/8/4N3/8/8/PP3PPP/4K3 w - - 0 1', { marks: ['e5'] }),
        quiz('What makes a square a good outpost for a knight?', ['No enemy pawn can ever attack it', 'It is on the edge', 'A rook is behind it'], 0, 'If no pawn can chase the piece away, it can stay and dominate.'),
        quiz('Which pieces are best placed on outposts?', ['Knights', 'Kings', 'Pawns'], 0, 'Knights are short-range pieces, so a central outpost gives them maximum scope.'),
      ] },
      { id: 'rooks-files', title: 'Rooks and open files', steps: [
        info('Rooks work best on open files — files with no pawns — and on the seventh rank. Place your rooks where the pawns have gone and they will attack from behind.', 'r4rk1/pp3ppp/8/8/8/8/PP3PPP/3R1RK1 w - - 0 1', { arrows: [['d1', 'd8']] }),
        quiz('Where should a rook stand relative to a passed pawn?', ['Behind it', 'In front of it', 'Next to the king'], 0, '“Rooks belong behind passed pawns” — yours or your opponent’s.'),
        quiz('What is an open file?', ['A file with no pawns on it', 'The a-file', 'A file where the king stands'], 0, 'Rooks and queens love open files.'),
      ] },
      { id: 'thinking', title: 'How to choose a move', steps: [
        info('Before every move, ask: what is my opponent threatening? Then list your candidate moves, starting with forcing ones — checks, captures and threats — and compare the positions that result. Only then play.'),
        quiz('What should you check first on your turn?', ['What my opponent’s last move threatens', 'Whether I can castle', 'Which piece I haven’t moved'], 0, 'Most blunders come from not noticing a threat.'),
        quiz('Which group is a useful first scan for forcing moves?', ['Checks, captures and threats', 'Pawn moves', 'Retreats'], 0, 'Forcing moves limit your opponent’s replies, so they are easiest to calculate.'),
      ] },
    ],
  },
  {
    id: 'endgames', title: 'Endgames', level: 'Beginner → Intermediate', icon: '♔', blurb: 'Turn small advantages into wins: basic mates and pawn endings.',
    lessons: [
      { id: 'queen-mate', title: 'Mate with king and queen', steps: [
        info('King and queen against a lone king is always a win. The idea: use the queen to restrict the enemy king to the edge, bring your own king close, then deliver mate. Beware of stalemate!', '7k/5K2/8/8/8/8/8/6Q1 w - - 0 1'),
        mate('Your king guards the queen’s mating square. Deliver checkmate in one.', '7k/5K2/8/8/8/8/8/6Q1 w - - 0 1', { why: 'The queen gives check while the king takes away the escape squares.' }),
        quiz('What is the biggest danger when you have an extra queen?', ['Stalemate', 'Running out of pawns', 'Castling'], 0, 'If the lone king has no legal move and isn’t in check, the game is drawn.'),
      ] },
      { id: 'rook-mate', title: 'Mate with king and rook', steps: [
        info('King and rook against king is also a win, but takes more technique. You use the rook to cut the king off along a rank or file and walk your king up to meet him. Then the rook delivers mate on the edge.', '7k/8/6K1/8/8/8/8/R7 w - - 0 1'),
        mate('The black king is on the edge and your king stands opposite. Deliver mate.', '7k/8/6K1/8/8/8/8/R7 w - - 0 1', { why: 'The king covers g7 and h7, so the rook check on the back rank is mate.' }),
      ] },
      { id: 'opposition', title: 'The opposition', steps: [
        info('In king and pawn endings the kings fight over key squares. When two kings face each other with one square between them, the player who does NOT have to move has the opposition — the other king must step aside.', '8/8/4k3/8/4K3/8/8/8 w - - 0 1', { arrows: [['e4', 'e6']] }),
        quiz('In the diagram it is White’s move. Who has the opposition?', ['White', 'Black', 'Nobody'], 1, 'White must move, so Black — the side not to move — has the opposition.'),
        quiz('Why is the opposition important?', ['It lets your king advance and win key squares', 'It wins a piece', 'It forces a draw'], 0, 'The king with the opposition gets to move forward while the other must give way.'),
      ] },
      { id: 'pawn-race', title: 'Passed pawns and the square', steps: [
        info('Rule of the square: draw a square from the pawn to its promotion rank. If the enemy king can step inside that square, he can catch the pawn. If not, the pawn runs through. Here the pawn on a4 needs four moves, so its square is a4–d8.', '7k/8/8/8/P7/8/8/K7 w - - 0 1', { marks: ['a4', 'b4', 'c4', 'd4', 'a5', 'b5', 'c5', 'd5', 'a6', 'b6', 'c6', 'd6', 'a7', 'b7', 'c7', 'd7', 'a8', 'b8', 'c8', 'd8'] }),
        quiz('With White to move, can the black king on h8 catch the pawn on a4?', ['No, it is outside the square', 'Yes, easily', 'Only with check'], 0, 'The king is too far away: the pawn queens first.'),
        move('Promote with check if you can. Which promotion choice wins most simply here?', '8/8/8/8/8/5k2/p7/6K1 b - - 0 1', ['a1=Q+'], { why: 'A new queen with check forces matters.' }),
      ] },
    ],
  },
  {
    id: 'openings', title: 'Openings', level: 'Beginner → Intermediate', icon: '♗', blurb: 'Learn the first moves of popular openings by playing them.',
    lessons: [
      { id: 'principles', title: 'Opening principles', steps: [
        info('Three goals in the opening: control the center, develop your pieces, and get your king safe. If you follow these you will reach a good position even without memorizing theory.'),
        quiz('Which is NOT an opening principle?', ['Grab as many pawns as possible with the queen', 'Control the center', 'Castle early'], 0, 'Chasing pawns with the queen loses time and exposes her.'),
        quiz('How many times should you move a piece in the opening?', ['Once, unless there is a good reason', 'As many as you like', 'Never'], 0, 'Every extra move is a tempo for the opponent.'),
      ] },
      { id: 'italian', title: 'The Italian Game', steps: [
        info('The Italian Game starts 1.e4 e5 2.Nf3 Nc6 3.Bc4. White develops quickly and aims the bishop at f7, Black’s weakest square.', START, { arrows: [['c4', 'f7', 3]] }),
        seq('Play the Italian Game as White. Make the moves; Black replies automatically.', 'w', ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O']),
        quiz('What is the target of the bishop on c4?', ['The f7 pawn', 'The a7 pawn', 'The queen'], 0, 'f7 is guarded only by the king early in the game.'),
      ] },
      { id: 'ruy-lopez', title: 'The Ruy Lopez', steps: [
        info('The Ruy Lopez (Spanish Game) goes 1.e4 e5 2.Nf3 Nc6 3.Bb5. The bishop pressures the knight that defends e5. It is one of the oldest and most respected openings.', START, { arrows: [['b5', 'c6', 3]] }),
        seq('Play the Ruy Lopez as White.', 'w', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7']),
      ] },
      { id: 'queens-gambit', title: 'The Queen’s Gambit', steps: [
        info('1.d4 d5 2.c4 is the Queen’s Gambit. White offers a pawn to deflect Black’s center pawn. If Black takes it, White can regain it and gets a big center.', START, { arrows: [['c4', 'd5', 3]] }),
        seq('Play the Queen’s Gambit Declined as White.', 'w', ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O']),
      ] },
      { id: 'sicilian', title: 'The Sicilian Defense (as Black)', steps: [
        info('The Sicilian (1.e4 c5) is Black’s most popular answer to 1.e4. Black fights for the center from the side and gets an unbalanced game with winning chances.', 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'),
        seq('Play the Najdorf Sicilian as Black. White moves first; you answer.', 'b', ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']),
      ] },
      { id: 'traps', title: 'Opening traps', steps: [
        info('Traps are natural-looking moves that lose to a tactic. Knowing a few helps you win games — and avoid losing them.'),
        move('Defend against Scholar’s mate: 1.e4 e5 2.Bc4 Nc6 3.Qh5 — Black must stop Qxf7#. Find a safe defense.', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', ['g6', 'Qe7', 'Nh6'], { why: 'Never leave f7 undefended against a queen and bishop.' }),
        seq('Legal’s mate: White sacrifices the queen for a quick checkmate. Play the White moves.', 'w', ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6', 'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#']),
      ] },
    ],
  },
];

export const ALL_LESSONS = COURSES.flatMap(course => course.lessons.map(lesson => ({ ...lesson, course: course.id })));
export const LESSONS_FLAT_COUNT = ALL_LESSONS.length;
export const lessonById = id => ALL_LESSONS.find(lesson => lesson.id === id);
