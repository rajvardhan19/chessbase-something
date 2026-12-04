'use client';
import {useEffect,useState} from 'react';
import {Chess} from 'chess.js';
import {PlayPosition} from '../components/PlayPosition';
import '../explore/explore.css';
export default function PlayPage(){
 const [position,setPosition]=useState<{fen:string;title:string;side?:'w'|'b'}|null>(null),[error,setError]=useState('');
 useEffect(()=>{try{const params=new URLSearchParams(location.search);const fen=params.get('fen');if(!fen)throw new Error('Choose a position in the universe first.');const chess=new Chess(fen);setPosition({fen:chess.fen(),title:params.get('title')?.slice(0,160)||'Your continuation',side:params.get('side')==='b'?'b':params.get('side')==='w'?'w':undefined});}catch{setError('This playing link has no valid chess position. Choose a position in the universe to start.');}},[]);
 function returnToUniverse(){if(position)location.href='/explore#'+new URLSearchParams({position:position.fen.split(' ').slice(0,4).join(' ')}).toString();}
 return <main className="practice-page"><a className="practice-brand" href="/explore">Knightspace <span>PLAY YOUR CONTINUATION</span></a>{error?<div className="practice-error" role="alert"><h1>Position unavailable</h1><p>{error}</p><a href="/explore">Explore openings</a></div>:position?<PlayPosition fen={position.fen} title={position.title} initialSide={position.side} onClose={returnToUniverse}/>:<p role="status">Preparing your board…</p>}<p className="practice-tab-hint">Your original universe tab keeps its camera and selection. Switch back whenever you like.</p></main>;
}
