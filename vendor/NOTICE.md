# Stockfish.js engine notice

This application bundles the lite, single-threaded Stockfish.js 19.0.1 WebAssembly engine from [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js), distributed under the GNU General Public License, version 3.0 (GPL-3.0).

- `stockfish-19-lite-single.js`
- `stockfish-19-lite-single.wasm`
- `stockfish-Copying.txt` (license text)

Upstream package: [stockfish@19.0.1](https://www.npmjs.com/package/stockfish/v/19.0.1). The single-threaded lite build avoids cross-origin isolation requirements and uses a reduced neural network. Source changes are not made to the bundled engine files.

The app also bundles `chess.js` 1.4.0 by Jeff Hlywa from [jhlywa/chess.js](https://github.com/jhlywa/chess.js), distributed under BSD-2-Clause. Its license text is in `chess-LICENSE.txt`.
