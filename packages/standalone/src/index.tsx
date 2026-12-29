// Copyright (C) 2024-2025 Guyutongxue
// 
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
// 
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
// 
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <http://www.gnu.org/licenses/>.

/* @refresh reload */
import { render } from "@solidjs/web";

import "./style.css";
import './animation-compat';

// Only the URL index is eager; portraits are fetched by visible history rows.
const historyFaces = import.meta.glob<string>("./board-art/history/*.webp", {
  eager: true,
  import: "default",
  query: "?url&no-inline",
});
Object.assign(window, {
  __GI_HISTORY_FACE__: (id: number) => historyFaces[`./board-art/history/${id}.webp`],
});

(async () => {
  if (import.meta.env.PROD) {
    await import("core-js");
  }
  const { App } = await import("./App");
  const root = document.getElementById("root")!;
  root.innerHTML = "";
  render(() => <App />, root);
})();
