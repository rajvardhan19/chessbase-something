export interface Occurrence{ply:number;fen:string;san:string|null;uci:string|null}
/** A "try it" moment: a famous game (`historic`) or an opening trap (`trap`), paused at `ply` before `keyMove`. */
export interface HistoricStory{id:string;kind?:'historic'|'trap';title:string;players:string;year:string;place?:string;keyMove?:string;description:string;source:string;ply:number;positions:Occurrence[]}
export interface PositionNode{id:string;fen:string;depth:number;label:string;games:string[];routes:{gameId:string;ply:number;moves:string[]}[];transposition:boolean;x:number;y:number;z:number}
export interface ConnectionGraph{nodes:PositionNode[];edges:{from:string;to:string;move:string;uci:string;games:string[]}[];games:{id:string;name:string;source:string;license:string;white:string;black:string;date:string;kind:string;positions:Occurrence[]}[];maxPly:number}
