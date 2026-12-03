// Upstream plays the arrival clip after following its own path to the place.
export function roomPoses(layout,clips){
  const places=Object.fromEntries(Object.entries(layout).map(([key,place])=>[key,{...place}]))
  let last,changed=false
  return {places,select(place,pose){
    if(!layout[place]||!Object.hasOwn(clips,'preset-'+pose))return false
    if(pose!==last){last=pose;changed=!changed}
    const selected=['preset-'+pose]
    places[place].clips={idle:selected,busy:selected}
    return changed
  }}
}
