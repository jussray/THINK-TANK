export function selectWorker(target,workers){
  const names={"static-origin":"think-tank","secure-front-door":"think-tank-public-front-door"};
  if(!Object.hasOwn(names,target)||!Array.isArray(workers))throw Error("Unverified deployment target or Worker inventory");
  const matches=workers.filter(w=>w.id===names[target]);
  if(matches.length!==1||!/^[a-f0-9]{32}$/.test(matches[0].tag||""))throw Error("Selected Worker identity unavailable or ambiguous");
  return {name:names[target],tag:matches[0].tag};
}
export function assertNoCompetingBuilds(triggers){
  if(!Array.isArray(triggers)||triggers.length!==0)throw Error("Selected Worker has a competing or unverified Workers Builds trigger");
}
