export interface Occurrence{ply:number;fen:string;san:string|null;uci:string|null}
export interface HistoricStory{id:string;title:string;players:string;year:string;place?:string;description:string;source:string;ply:number;positions:Occurrence[]}
export interface PositionNode{id:string;fen:string;depth:number;label:string;games:string[];routes:{gameId:string;ply:number;moves:string[]}[];transposition:boolean;x:number;y:number;z:number}
export interface ConnectionGraph{nodes:PositionNode[];edges:{from:string;to:string;move:string;uci:string;games:string[]}[];games:{id:string;name:string;source:string;license:string;white:string;black:string;date:string;kind:string;positions:Occurrence[]}[];maxPly:number}
