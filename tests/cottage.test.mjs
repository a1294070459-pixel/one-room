import test from 'node:test'
import assert from 'node:assert/strict'
import {roomFile,roomMain,snapshot} from '../yard/cottage.mjs'
import {roomPoses} from '../yard/room-poses.js'
import {createDemo} from '../sample/demo.mjs'

test('同一份会话状态驱动上游房间接口、日夜和地点',async()=>{
  const room=createDemo()
  const upstream=await import(roomFile('/yard/js/state.js'))
  const {PLACES,GENERATOR}=await import(roomFile('/yard/js/places.js'))
  for(const [action,place] of [['water','garden'],['sit','desk'],['walk','lawn'],['sleep','bed']]){
    room.act(action)
    const snap=snapshot(room.state()),view=upstream.roomState(snap)
    assert.equal(snap.pose,action);assert.equal(view.life.at,place)
    assert.equal(view.life.generator,GENERATOR);assert.ok(PLACES[place])
    assert.equal(view.life.crop.stage,'sprout')
  }
  room.night(true);assert.equal(snapshot(room.state()).previewHour,22)
  assert.equal(room.state().turns,0)
  assert.equal(roomFile('/yard/../secret.js'),null)
  assert.equal(roomFile('/yard/her/../../secret.js'),null)
  assert.equal(roomFile('/yard/package.json'),null)
  assert.ok((await roomMain()).includes('preset.select(state.life.at, snapshot.pose)'))
})

test('走向床的过程中从躺下切到睡觉，到达时取最新的原片',()=>{
  const original={bed:{clips:{idle:['nap']}}}
  const view=roomPoses(original,{'preset-lie':'/media/lie.webm','preset-sleep':'/media/sleep.webm'})
  const key=view.select('bed','lie')
  const walkingTo=view.places.bed
  assert.notEqual(view.select('bed','sleep'),key)
  assert.deepEqual(walkingTo.clips.idle,['preset-sleep'])
  assert.deepEqual(original.bed.clips.idle,['nap'])
})
