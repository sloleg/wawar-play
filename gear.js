/* Inventory art, drawn to remain legible on a 48px toolbar. */
(() => {
  const icon = (content) => '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 80 46" stroke-linejoin="round" stroke-linecap="round">' + content + '</svg>';
  const propeller = (x, y, angle) => `
    <g transform="translate(${x} ${y})">
      <path d="M-4 -1v6Q0 8 4 5V-1" fill="#242a32" stroke="#10171a" stroke-width="1.5"/>
      <path d="M-3 1v3l2 1V2" fill="#a5adb0"/>
      <ellipse rx="12.2" ry="5.6" fill="#cfe5e7" fill-opacity=".09" stroke="#97adb5" stroke-width="1.1" />
      <g transform="scale(1 .52) rotate(${angle})">
        <path d="M-2 1L-11 0l1-4 3-1 6 3L6-9l3 2-1 3-5 5 5 7-4 2-3-3-1-5z" fill="#c0cdd0" stroke="#222e32" stroke-width="1.4"/>
        <path d="M-2 1L-11 0l1-2 9 2L8-7 3 1 7 8 4 9 0 2Z" fill="#58646b"/>
      </g>
      <ellipse rx="2.9" ry="2" fill="#1e282c" stroke="#0f171c" />
      <ellipse rx="1.7" ry="1.2" cy="-.25" fill="#ffe478"/>
    </g>`;
  const tube = (dx) => `
    <g transform="translate(${dx} 0)">
      <path d="M20 24 31 5Q38-1 47 7L49 13 47 17 45 18 42 27 39 36Q32 47 20 38Z" fill="#384242" stroke="#10171c" stroke-width="2"/>
      <path d="M30 7Q36 1 45 6L48 11Q43 7 31 9" fill="#a7b5b7"/>
      <path d="M29 9Q41 6 48 15L46 18Q41 11 27 13" fill="#1b2528"/>
      <path d="M29 11Q38 9 43 14M35 6l-2 2M39 6l-1 2M43 7l-1 2" fill="none" stroke="#818d8d" stroke-width="1.3"/>
      <path d="M27 13Q39 10 46 18L41 31 22 21Z" fill="#777b59"/>
      <path d="M41 15 46 18 42 30 35 26Z" fill="#474c3b"/>
      <path d="M26 14 35 13 31 20 23 22Z" fill="#a6a87f"/>
      <path d="M22 20Q35 16 42 27L40 33 21 24Z" fill="#2c3435" stroke="#172125"/>
      <path d="M24 20Q32 17 38 23" fill="none" stroke="#a9b5b4" stroke-width="1.8"/>
      <circle cx="27" cy="31" r="11.9" fill="#202c2f" stroke="#10191c" stroke-width="2"/>
      <path d="M16 33A11.1 11.1 0 0 1 33 22" fill="none" stroke="#bac1b2" stroke-width="1.8"/>
      <circle cx="27" cy="31" r="8.2" fill="#15222c" stroke="#738083" stroke-width="1.3"/>
      <path d="M20 32Q20 24 28 24L33 27 22 35Z" fill="#3c7281"/>
      <path d="M21 31Q21 25 29 25L25 29Z" fill="#bbe6e6"/>
      <path d="M26 37 33 32Q31 38 26 37" fill="#6ba6b7"/>
    </g>`;
  window.gear = {
    rifle: icon(`
      <g transform="rotate(-16 40 22)">
        <path d="M2 32V18H20L22 16H33L35 13H40L41 16H46V14H59L63 16H65L67 12H69L70 17H78V21H57V23H43Q41 31 50 35L46 40Q35 35 35 24H32Q32 29 27 29H25L24 35H16L21 23H15L9 28L8 32Z" fill="#283137" stroke="#10171b" stroke-width="2" />
        <path d="M2 19H21V22H12L6 27V31H3Z" fill="#829095"/>
        <path d="M3 19H20V20H4V28H3Z" fill="#d2d7cc"/>
        <path d="M10 18H15V23L10 26Z" fill="#209ad4"/>
        <path d="M11 18H14V20L11 21Z" fill="#84e0ff"/>
        <path d="M22 24H26L23 34H18Z" fill="#646952"/>
        <path d="M25 25H31Q32 29 25 28" fill="#121a1e"/>
        <path d="M28 24V26L30 27" fill="none" stroke="#a3aba9" />
        <path d="M35 22H42Q41 31 50 35L46 40Q35 35 35 22" fill="#83865e" stroke="#141c1a" stroke-width="1.5"/>
        <path d="M37 24Q37 33 46 38M39 24Q39 31 47 36" stroke="#b6b995" fill="none" stroke-width="1.3" />
        <path d="M40 31 45 29 48 33 43 35Z" fill="#28b7ee"/>
        <path d="M20 18 24 16H43L46 19V23H19Z" fill="#58646b"/>
        <path d="M20 18 24 16H43L46 18Z" fill="#e0e0cf"/>
        <path d="M22 21H39L42 19M34 16 36 13H40" fill="none" stroke="#a1acb1" stroke-width="1.5"/>
        <path d="M44 16H60V21H44Z" fill="#808361"/>
        <path d="M44 16H60M61 18H78M67 16 68 13" fill="none" stroke="#c1cdca" stroke-width="1.4"/>
        <path d="M46 19H59" stroke="#2b322e" stroke-width="2" stroke-dasharray="1 3"/>
        <path d="M71 17V21M74 17V21" stroke="#101719" stroke-width="1.6"/>
      </g>`),
    kit: icon(`
      <g transform="rotate(-6 40 23)">
        <path d="M29 10V6Q29 3 33 3H47Q51 3 51 9" fill="none" stroke="#151e1c" stroke-width="6"/>
        <path d="M29 9V6Q29 3 33 3H47L50 6V9" fill="none" stroke="#acaa7f" stroke-width="2.5"/>
        <path d="M15 13 21 8 56 7 65 13V36L58 42H19L15 38Z" fill="#494f37" stroke="#141c18" stroke-width="2"/>
        <path d="M57 15 65 13 63 35 57 41Z" fill="#596044"/>
        <path d="M15 15 20 8 56 7 64 12 57 15Z" fill="#ced09b"/>
        <path d="M15 15Q15 12 21 12H53L58 15V37Q58 41 54 41H19L15 38Z" fill="#858960" stroke="#282f25" stroke-width="1.6"/>
        <path d="M16 16 21 13H54L57 16V21L51 25 19 24 16 21Z" fill="#a7aa77"/>
        <path d="M16 22 24 25H52L58 21M17 36 23 39H52L57 36" stroke="#586042" fill="none" stroke-width="2"/>
        <path d="M21 13 26 9H31L26 14V40H21ZM48 13 53 8H58L53 14V40H48Z" fill="#414935"/>
        <path d="M21 14H26M48 14H53" stroke="#2d3932" stroke-width="2"/>
        <path d="M21 16V23M48 16V23" stroke="#d7cc99" stroke-width="1.4"/>
        <path d="M20 24H27V31H20ZM47 24H54V31H47Z" fill="#b9bca1" stroke="#31382f" stroke-width="1.5"/>
        <path d="M22 28H25M49 28H52" stroke="#33382d" stroke-width="2"/>
        <rect x="27" y="16" width="20" height="20" rx="2" fill="#cd4330" stroke="#633829" stroke-width="1.3"/>
        <path d="M28 18 29 17H45L29 32Z" fill="#ee5840"/>
        <path d="M34 18H40V23H45V29H40V34H34V29H29V23H34Z" fill="#fff5db"/>
      </g>`),
    radio: icon(`
      <g transform="rotate(13 40 23)">
        <path d="M47 16V3" stroke="#111a1e" stroke-width="5"/>
        <path d="M46.5 14V3" stroke="#9eaaae" stroke-width="1.8"/>
        <path d="M28 16V10H34V13H37V9H42V14H44V10H50V14H53V40L49 43H29L26 40V26H24V19H26V16Z" fill="#354143" stroke="#10161a" stroke-width="2"/>
        <path d="M28 11H34M37 10H42M45 11H49" stroke="#aab4af" stroke-width="2"/>
        <path d="M26 16 31 13H49L53 16Z" fill="#b5bfbb"/>
        <path d="M49 16H53V40L49 43Z" fill="#535f61"/>
        <path d="M27 16H48V42H30L27 40Z" fill="#202d32"/>
        <path d="M28 17H47M27 18V38M48 18V39" stroke="#7e8d92" stroke-width="1.4"/>
        <rect x="30" y="18" width="15" height="8" rx="1" fill="#bde899"/>
        <path d="M31 19H42L31 24" fill="#ebffc2"/>
        <path d="M33 24V23M36 24V22M39 24V21M42 24V20" stroke="#34573b" stroke-width="1.6"/>
        <path d="M31 29H44M31 32H44" stroke="#8f9ca0" stroke-width="1.5"/>
        <path d="M31 36H45M31 39H45" stroke="#abb4af" stroke-width="2.2" stroke-dasharray="2 3.4"/>
        <path d="M25 20V25M32 36H33" stroke="#ff9a47" stroke-width="2.4"/>
      </g>`),
    fpv: icon(`
      <path d="M14 9 66 36M14 36 66 9" stroke="#11181c" stroke-width="8"/>
      <path d="M14 8 66 35M14 35 66 8" stroke="#6b7981" stroke-width="3.6"/>
      <path d="M14 6 66 33M14 33 66 6" stroke="#c4cdd0" stroke-width="1"/>
      <path d="M39 15 44 5 50 3" fill="none" stroke="#151d22" stroke-width="3"/>
      <path d="M45 5 50 3" stroke="#db5850" stroke-width="3"/>
      ${propeller(14,7,17)}${propeller(66,7,-24)}
      <path d="M29 13 34 8H47L52 15V31L46 38H34L29 33Z" fill="#333e45" stroke="#0d1318" stroke-width="2"/>
      <path d="M31 14 35 10H46L49 15V25H31Z" fill="#f3a725"/>
      <path d="M31 14 35 10H46L49 14V21H31Z" fill="#ffe070"/>
      <path d="M31 16H49V20H31Z" fill="#444d52"/>
      <path d="M32 11V23M48 14V24" stroke="#ffcb37" stroke-width="1.5"/>
      <path d="M30 27H49L51 30H29Z" fill="#9eaab0"/>
      <path d="M30 32H34M46 32H50" stroke="#45def5" stroke-width="2"/>
      <circle cx="40" cy="32" r="6.8" fill="#101d26" stroke="#707d84" stroke-width="1.8"/>
      <circle cx="40" cy="32" r="3.8" fill="#2a5765"/>
      <circle cx="38.7" cy="30.6" r="1.7" fill="#b7f4ff"/>
      ${propeller(14,38,-27)}${propeller(66,38,33)}`),
    bino: icon(`
      ${tube(-8)}
      <path d="M27 17 49 17 49 27 31 30Z" fill="#555f56" stroke="#162025" stroke-width="2"/>
      <path d="M31 19H47" stroke="#b7bda0" stroke-width="2"/>
      <path d="M36 17 39 11 46 13 47 21 42 30 35 29 33 24Z" fill="#303c40" stroke="#141d20" stroke-width="1.8"/>
      <path d="M37 17 45 19M36 20 44 22M35 23 43 25" stroke="#9ea9aa" stroke-width="1.7" />
      ${tube(20)}
    `)
  };
})();
