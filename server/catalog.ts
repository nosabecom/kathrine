import { createHash } from 'node:crypto';
import type { CatalogItem, CatalogQuality, CatalogSort, Media, SeriesDetail, SeriesSeason, SeriesSummary } from '../shared/types.js';

const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const seriesTitle=(media:Media)=>media.series?.normalize('NFC').trim().replace(/\s+/g,' ')||'';
const seasonNumber=(media:Media)=>Number.isInteger(media.season)&&media.season! >= 0?media.season!:null;
const seasonOrder=(value:number|null)=>value===null?Number.MAX_SAFE_INTEGER:value===0?Number.MAX_SAFE_INTEGER-1:value;
const videoHeight=(media:Media)=>media.streams.find(s=>s.type==='video')?.height||0;
const videoHdr=(media:Media)=>media.streams.find(s=>s.type==='video')?.hdr;
export function compareEpisodes(a:Media,b:Media) {
  return seasonOrder(seasonNumber(a))-seasonOrder(seasonNumber(b))
    || (a.episode??Number.MAX_SAFE_INTEGER)-(b.episode??Number.MAX_SAFE_INTEGER)
    || collator.compare(a.sortTitle||a.title,b.sortTitle||b.title) || a.id.localeCompare(b.id);
}
export function buildSeries(items:Media[]):SeriesDetail[] {
  const groups=new Map<string,Media[]>();
  for(const item of items) {
    const title=seriesTitle(item);if(!title)continue;
    const key=JSON.stringify([item.libraryId,title.toLocaleLowerCase('en')]);
    const group=groups.get(key)||[];group.push(item);groups.set(key,group);
  }
  return [...groups].map(([key,episodes])=>{
    episodes.sort(compareEpisodes);
    const firstEpisode=episodes[0];
    const seasons:SeriesSeason[]=[];
    for(const episode of episodes) {
      const number=seasonNumber(episode);
      let season=seasons.find(s=>s.number===number);
      if(!season){season={number,title:number===null?'Other episodes':number===0?'Specials':`Season ${number}`,episodes:[],imageMediaId:episode.id};seasons.push(season);}
      season.episodes.push(episode);
    }
    const inProgress=episodes.filter(m=>!m.completed&&m.position>0).sort((a,b)=>(b.progressUpdatedAt||0)-(a.progressUpdatedAt||0)||compareEpisodes(a,b));
    const continueEpisode=inProgress[0]||episodes.find(m=>!m.completed)||null;
    const addedAt=episodes.reduce((max,m)=>Math.max(max,m.addedAt||0),0);
    const maxHeight=episodes.reduce((max,m)=>Math.max(max,videoHeight(m)),0)||undefined;
    const hdr=episodes.map(videoHdr).find(Boolean);
    return {id:'series-'+createHash('sha256').update(key).digest('hex').slice(0,32),libraryId:firstEpisode.libraryId,title:seriesTitle(firstEpisode),imageMediaId:firstEpisode.id,overview:episodes.find(m=>m.seriesOverview)?.seriesOverview,genres:episodes.find(m=>m.genres?.length)?.genres,metadataSources:[...new Map(episodes.flatMap(m=>m.metadataSources||[]).map(s=>[s.url,s])).values()],artworkVersion:firstEpisode.artworkVersion,year:firstEpisode.seriesYear||episodes.map(m=>m.year).filter((y):y is number=>!!y).sort((a,b)=>a-b)[0],seasonCount:seasons.filter(s=>s.number!==null&&s.number>0).length,episodeCount:episodes.length,completedEpisodes:episodes.filter(m=>m.completed).length,addedAt,maxHeight,hdr,seasons,firstEpisode,continueEpisode};
  }).sort((a,b)=>collator.compare(a.title,b.title)||a.id.localeCompare(b.id));
}
export function seriesSummary({seasons,firstEpisode,continueEpisode,...summary}:SeriesDetail):SeriesSummary {return summary;}
export function findNextEpisode(items:Media[],mediaId:string):Media|null {
  const current=items.find(m=>m.id===mediaId);
  if(!current||!seriesTitle(current))return null;
  const key=seriesTitle(current).toLocaleLowerCase('en');
  const episodes=items.filter(m=>m.libraryId===current.libraryId&&seriesTitle(m).toLocaleLowerCase('en')===key).sort(compareEpisodes);
  const index=episodes.findIndex(m=>m.id===mediaId);
  return index>=0&&index+1<episodes.length?episodes[index+1]:null;
}
export function catalog(items:Media[],options:{view?:string;q?:string;sort?:CatalogSort;genre?:string;unwatched?:boolean;quality?:CatalogQuality;limit:number;offset:number}) {
  const query=options.q?.trim().toLocaleLowerCase('en')||'';
  const genreFilter=options.genre?.trim().toLocaleLowerCase('en')||'';
  const matches=(media:Media)=>{
    if(!query)return true;
    const fields=[media.title,media.series||'',media.year?String(media.year):'',...(media.genres||[])];
    return fields.some(s=>s.toLocaleLowerCase('en').includes(query));
  };
  const matchesQuality=(height:number,hdr?:string)=>{
    if(options.quality==='4k')return height>=2000;
    if(options.quality==='hdr')return Boolean(hdr);
    return true;
  };
  if(options.view==='continue') {
    const media=items.filter(m=>!m.completed&&m.position>0&&matches(m)&&(!genreFilter||(m.genres||[]).some(g=>g.toLocaleLowerCase('en')===genreFilter))&&matchesQuality(videoHeight(m),videoHdr(m))).sort((a,b)=>(b.progressUpdatedAt||0)-(a.progressUpdatedAt||0)||compareEpisodes(a,b));
    return {items:media.slice(options.offset,options.offset+options.limit).map(m=>({kind:'media' as const,id:m.id,media:m})),total:media.length,genres:[] as string[]};
  }
  const genreSet=new Map<string,string>();
  const recordGenres=(list?:string[])=>{for(const g of list||[]){const clean=g.trim();if(clean&&!genreSet.has(clean.toLocaleLowerCase('en')))genreSet.set(clean.toLocaleLowerCase('en'),clean);}};
  const entries:CatalogItem[]=[];
  for(const media of items){
    if(seriesTitle(media))continue;
    if(options.view==='favorites'&&!media.favorite)continue;
    recordGenres(media.genres);
    if(!matches(media))continue;
    if(genreFilter&&!(media.genres||[]).some(g=>g.toLocaleLowerCase('en')===genreFilter))continue;
    if(options.unwatched&&media.completed)continue;
    if(!matchesQuality(videoHeight(media),videoHdr(media)))continue;
    entries.push({kind:'media',id:media.id,media});
  }
  for(const series of buildSeries(items)) {
    const episodes=series.seasons.flatMap(s=>s.episodes);
    if(options.view==='favorites'&&!episodes.some(m=>m.favorite))continue;
    recordGenres(series.genres);
    if(!episodes.some(matches)&&!(query&&series.year&&String(series.year).includes(query)))continue;
    if(genreFilter&&!(series.genres||[]).some(g=>g.toLocaleLowerCase('en')===genreFilter))continue;
    if(options.unwatched&&series.completedEpisodes>=series.episodeCount)continue;
    if(!matchesQuality(series.maxHeight||0,series.hdr))continue;
    entries.push({kind:'series',id:series.id,series:seriesSummary(series)});
  }
  const sort=options.sort||'title';
  const entryTitle=(item:CatalogItem)=>item.kind==='series'?item.series.title:item.media.sortTitle;
  const entryAdded=(item:CatalogItem)=>item.kind==='series'?(item.series.addedAt||0):(item.media.addedAt||0);
  const entryYear=(item:CatalogItem)=>item.kind==='series'?(item.series.year||0):(item.media.year||0);
  entries.sort((a,b)=>{
    if(sort==='recent')return (entryAdded(b)-entryAdded(a))||collator.compare(entryTitle(a),entryTitle(b))||a.id.localeCompare(b.id);
    if(sort==='year')return (entryYear(b)-entryYear(a))||collator.compare(entryTitle(a),entryTitle(b))||a.id.localeCompare(b.id);
    return collator.compare(entryTitle(a),entryTitle(b))||a.id.localeCompare(b.id);
  });
  const genres=[...genreSet.values()].sort((a,b)=>collator.compare(a,b));
  return {items:entries.slice(options.offset,options.offset+options.limit),total:entries.length,genres};
}
