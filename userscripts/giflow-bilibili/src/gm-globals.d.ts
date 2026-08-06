/* Tampermonkey / Userscripts globals */
declare const GM_info: { scriptHandler?: string } | undefined;
declare const GM:
  | {
      info?: { scriptHandler?: string };
      getValue?: <T>(key: string, def?: T) => Promise<T>;
      setValue?: (key: string, value: unknown) => Promise<void>;
    }
  | undefined;
declare function GM_getValue<T>(key: string, def?: T): T;
declare function GM_setValue(key: string, value: unknown): void;
declare function GM_registerMenuCommand(caption: string, onClick: () => void): void;
