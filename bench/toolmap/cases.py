"""cases.py: one or more cases per MCP tool (lane fw-mcp-local-map). A case = a plain-language ask that needs ONE tool (the
prompt never names it), a setup of harness calls, and a check over the final scene. Verdict logic lives in runner.py:
  pass    = a target tool ran without an error result AND check(w, calls) is true
  partial = a target tool ran but the check failed / only errored results / needed a retry after errors
  fail    = no target tool ran OK (no tool call at all, wrong tool, or only errors)
weak=True: the check only proves the call succeeded (the effect is not visible to list_scene or a read tool).
Tool names are the bridge's (tools/agent catalog); groups are the run units ("one tool group at a time").
"""


def B(name, x=0, y=0.5, z=0, color='#888888', type='box', **kw):
    o = dict(type=type, name=name, position=[x, y, z], color=color); o.update(kw)
    return ('create_objects', {'objects': [o]})


class W:
    """the world after the run: list_scene objects + helpers"""
    def __init__(self, objs, call):
        self.objs, self.call = objs, call

    def obj(self, name):
        for o in self.objs:
            if o.get('name') == name: return o
        raise KeyError(name)

    def has(self, name): return any(o.get('name') == name for o in self.objs)
    def names(self): return [o.get('name') for o in self.objs]
    def count(self, prefix=''): return sum(1 for o in self.objs if str(o.get('name', '')).startswith(prefix))


def ok(w, calls, tool):  # a target-tool result text of the last OK call
    return [c for c in calls if c['tool'] == tool and not c['err']]


def txt(calls, tool): return ' '.join(c['text'] for c in calls if c['tool'] == tool and not c['err'])


def near(a, b, tol=0.35): return all(abs(x - y) <= tol for x, y in zip(a, b))


def color_is(o, want):
    c = str(o.get('color', '')).lstrip('#').lower()
    return {'red': c[0:2] >= 'a0' and c[2:4] <= '70', 'blue': c[4:6] >= 'a0' and c[0:2] <= '70', 'green': c[2:4] >= 'a0' and c[0:2] <= '90' and c[4:6] <= '90'}[want]


CASES = []


def C(id, group, tools, prompt, setup=(), check=None, weak=False, turns=8):
    CASES.append(dict(id=id, group=group, tools=tools.split(','), prompt=prompt, setup=list(setup), check=check, weak=weak, turns=turns))


# ---- scene: the core editing tools -------------------------------------------------------------------------------
C('create-box', 'scene', 'create_objects', 'Add a red box called crate to the scene, about 1 metre wide, standing on the ground.',
  check=lambda w, c: w.has('crate') and color_is(w.obj('crate'), 'red'))
C('create-many', 'scene', 'create_objects', 'Make a row of five small spheres named ball-1 to ball-5 along the x axis, 2 metres apart, starting at x=0.',
  check=lambda w, c: all(w.has('ball-%d' % i) for i in range(1, 6)) and abs(w.obj('ball-5')['position'][0] - w.obj('ball-1')['position'][0]) > 6)
C('update-move', 'scene', 'update_objects', 'Move the box called crate to x=5, z=3, keeping its height.', [B('crate', 0, 0.5, 0, '#cc3333')],
  lambda w, c: near(w.obj('crate')['position'], [5, 0.5, 3], 0.4))
C('update-scale-color', 'scene', 'update_objects', 'Make the box called crate twice as tall and paint it blue.', [B('crate')],
  lambda w, c: color_is(w.obj('crate'), 'blue') and w.obj('crate')['scale'][1] > 1.5)
C('delete', 'scene', 'delete_objects', 'Delete the sphere named ball-2 and leave the others.', [B('ball-1', 0), B('ball-2', 2, type='sphere'), B('ball-3', 4)],
  lambda w, c: not w.has('ball-2') and w.has('ball-1') and w.has('ball-3'))
C('group', 'scene', 'group_objects', 'Group the boxes post-a and post-b into one group called gate.', [B('post-a', 0), B('post-b', 3)],
  lambda w, c: w.has('gate'))
C('duplicate', 'scene', 'duplicate', 'Make 3 copies of the box called tile, each 2 metres further along x.', [B('tile', 0, 0.5, 0, '#44aa44')],
  lambda w, c: sum(1 for o in w.objs if o.get('type') == 'Mesh') >= 4)
C('align', 'scene', 'align_objects', 'Line up the three boxes a1, a2, a3 so they sit at the same x as a1 (a line along z).', [B('a1', 1, 0.5, 0), B('a2', 4, 0.5, 3), B('a3', -2, 0.5, 6)],
  lambda w, c: abs(w.obj('a2')['position'][0] - w.obj('a1')['position'][0]) < 0.3 and abs(w.obj('a3')['position'][0] - w.obj('a1')['position'][0]) < 0.3)
C('list-scene', 'scene', 'list_scene', 'How many objects are in the scene and what are their names? Answer in one sentence.', [B('p-one', 0), B('p-two', 3), B('p-three', 6)],
  lambda w, c: len(ok(w, c, 'list_scene')) >= 1, True)
C('clear', 'scene', 'clear_scene', 'Remove everything from the scene.', [B('x1', 0), B('x2', 3)], lambda w, c: len(w.objs) == 0)
C('undo', 'scene', 'history', 'I did not want the box called oops, undo that last step you just did. (Make the box oops first, then undo it.)',
  check=lambda w, c: not w.has('oops') and ok(w, c, 'history') != [], weak=False)
C('set-pivot', 'scene', 'set_pivot', 'Set the pivot of the box called door to its left edge (x=-1 relative to its centre) without moving it.', [B('door', 0, 1, 0, '#8b5a2b', scale=[2, 2, 0.2])],
  lambda w, c: len(ok(w, c, 'set_pivot')) >= 1, True)
C('create-pivot', 'scene', 'set_pivot', 'Put the boxes arm-a and arm-b under one new group whose origin is the point x=0, y=0, z=0, so I can turn them together.', [B('arm-a', 2), B('arm-b', 4)],
  lambda w, c: len([x for x in ok(w, c, 'set_pivot') if (x.get('args') or {}).get('group')]) >= 1, True)
C('set-geometry', 'scene', 'set_geometry', 'Change the box called pillar into a cylinder, 0.5 m radius and 4 m tall.', [B('pillar')],
  lambda w, c: 'ylinder' in str(w.obj('pillar').get('geometry')))
C('create-shapes', 'scene', 'create_shapes', 'Build a tiny table in one go: a flat top 2x0.1x1 m at height 1 and four legs 0.1 m thick under the corners. Name them table-*.',
  check=lambda w, c: w.count('table') >= 5)
C('boolean', 'scene', 'boolean_objects', 'Cut a hole in the box called wall with the cylinder called cutter, keep nothing of the cutter.', [B('wall', 0, 1, 0, scale=[3, 2, 0.5]), B('cutter', 0, 1, 0, type='cylinder')],
  lambda w, c: len(ok(w, c, 'boolean_objects')) >= 1, True)
C('convert-mesh', 'scene', 'convert_to_mesh', 'Merge the boxes bit-1 and bit-2 into one single mesh.', [B('bit-1', 0), B('bit-2', 2)],
  lambda w, c: len(ok(w, c, 'convert_to_mesh')) >= 1, True)
C('simplify', 'scene', 'simplify_mesh', 'Cut the triangle count of the sphere called blob to about half.', [B('blob', type='sphere')],
  lambda w, c: len(ok(w, c, 'simplify_mesh')) >= 1, True)

# ---- shapes: the generators ------------------------------------------------------------------------------------
C('lathe', 'shapes', 'create_lathe', 'Turn a vase on a lathe: 0.3 m wide at the base, bulging to 0.5 m at 0.6 m height and 0.2 m at the 1 m top. Name it vase.',
  check=lambda w, c: w.has('vase'))
C('tube', 'shapes', 'create_tube', 'Run a pipe 0.1 m thick from (0,1,0) through (2,1,1) to (4,1,0). Name it pipe.', check=lambda w, c: w.has('pipe'))
C('extrude', 'shapes', 'extrude_shape', 'Extrude a triangular sign outline (0,0),(2,0),(1,1.5) by 0.2 m. Name it sign.', check=lambda w, c: w.has('sign'))
C('mesh-raw', 'shapes', 'create_mesh', 'Make a single flat square pane from raw vertices at y=1, 2 m on a side, called pane.', check=lambda w, c: w.has('pane'))
C('loft', 'shapes', 'create_loft', 'Sweep a small circle along a gentle curve to make a rail called rail, about 4 m long.', check=lambda w, c: len(ok(w, c, 'create_loft')) >= 1, weak=True)
C('text', 'shapes', 'create_text', 'Add a 3D sign that says WELCOME, solid with a little depth, named welcome-sign.', check=lambda w, c: w.has('welcome-sign') or len(ok(w, c, 'create_text')) >= 1)
C('list-fonts', 'shapes', 'list_fonts', 'Which fonts can I use for 3D text? List a few.', check=lambda w, c: len(ok(w, c, 'list_fonts')) >= 1, weak=True)
C('path', 'shapes', 'create_path', 'Add a patrol path with four corner points around a 6 m square at ground level, named patrol.', check=lambda w, c: len(ok(w, c, 'create_path')) >= 1, weak=True)
C('vector', 'shapes', 'create_vector', 'Add a flat 2D star shape, 1 m across, called star.', check=lambda w, c: len(ok(w, c, 'create_vector')) >= 1, weak=True)
C('edit-mesh', 'shapes', 'edit_mesh', 'Take the box called block and extrude its top face up by 1 m.', [B('block')], check=lambda w, c: len(ok(w, c, 'edit_mesh')) >= 1, weak=True)
C('check-shapes', 'shapes', 'check_shapes', 'Check my build for floating or overlapping parts and tell me what you find.', [B('roof', 0, 3), B('wall-1', 0, 0.5)],
  check=lambda w, c: len(ok(w, c, 'check_shapes')) >= 1, weak=True)

# ---- look: materials, light, sky, post --------------------------------------------------------------------------
C('material', 'look', 'set_material', 'Make the sphere called ball look like shiny gold metal.', [B('ball', type='sphere')],
  lambda w, c: len(ok(w, c, 'set_material')) >= 1 and (w.obj('ball').get('materialType') or '') != '')
C('list-materials', 'look', 'list_materials', 'What material does each object in the scene use?', [B('m1'), B('m2', 3)], lambda w, c: len(ok(w, c, 'list_materials')) >= 1, True)
C('get-material', 'look', 'get_material', 'Give me the full material settings of the box called m1.', [B('m1', 0, 0.5, 0, '#aa2222')], lambda w, c: len(ok(w, c, 'get_material')) >= 1, True)
C('sky', 'look', 'set_sky', 'Make it a sunset sky with a bit of fog.', check=lambda w, c: 'sunset' in (w.call('get_environment', {}) or '').lower())
C('light', 'look', 'set_light', 'Add a warm point light above the origin at 3 m, called lamp.', check=lambda w, c: len(ok(w, c, 'set_light')) >= 1, weak=True)
C('get-env', 'look', 'get_environment', 'What sky and lighting does the scene have right now?', check=lambda w, c: len(ok(w, c, 'get_environment')) >= 1, weak=True)
C('post', 'look', 'set_post', 'Turn on a bloom effect.', check=lambda w, c: 'loom' in (w.call('get_post', {}) or ''))
C('look-preset', 'look', 'set_look_preset', 'Give the scene the product-shot look.', check=lambda w, c: len(ok(w, c, 'set_look_preset')) >= 1, weak=True)
C('get-post', 'look', 'get_post', 'Which post effects are on right now?', check=lambda w, c: len(ok(w, c, 'get_post')) >= 1, weak=True)
C('shader', 'look', 'create_shader', 'Give the box called cube a node shader that pulses between red and blue over time.', [B('cube')], check=lambda w, c: len(ok(w, c, 'create_shader')) >= 1, weak=True)
C('uv', 'look', 'uv_unwrap', 'Unwrap the UVs of the box called cube with a smart unwrap.', [B('cube')], check=lambda w, c: len(ok(w, c, 'uv_unwrap')) >= 1, weak=True)
C('uv-tile', 'look', 'set_uv', 'Tile the texture on the box called cube four times across.', [B('cube')], check=lambda w, c: len(ok(w, c, 'set_uv')) >= 1, weak=True)

# ---- game: play, physics, HUD, levels ---------------------------------------------------------------------------
C('physics', 'game', 'set_physics', 'Make the sphere called ball a dynamic physics body that bounces (heavy: 5 kg).', [B('ball', 0, 3, 0, type='sphere')],
  lambda w, c: (w.obj('ball').get('physics') or {}).get('mode') == 'dynamic')
C('joint', 'game', 'create_joints', 'Weld the boxes lid and base together with a fixed joint.', [B('lid', 0, 1.5), B('base', 0, 0.5)], check=lambda w, c: len(ok(w, c, 'create_joints')) >= 1, weak=True)
C('simulate', 'game', 'control_simulation', 'Start the physics simulation.', check=lambda w, c: len(ok(w, c, 'control_simulation')) >= 1, weak=True)
C('spawn', 'game', 'place_spawn', 'Make the player start at x=2, z=-4 facing the origin.', check=lambda w, c: len(ok(w, c, 'place_spawn')) >= 1, weak=True)
C('play-camera', 'game', 'set_play_camera', 'Switch Play to a third-person camera.', check=lambda w, c: len(ok(w, c, 'set_play_camera')) >= 1, weak=True)
C('checkpoint', 'game', 'set_checkpoint', 'Add a checkpoint pad at x=10, z=0 named cp-1.', check=lambda w, c: len(ok(w, c, 'set_checkpoint')) >= 1, weak=True)
C('portal', 'game', 'set_portal', 'Add a portal at x=-6, z=2 that takes the player to a level called level-2.', check=lambda w, c: len(ok(w, c, 'set_portal')) >= 1, weak=True)
C('levels', 'game', 'set_levels', 'Define two levels, Forest and Cave, in that order.', check=lambda w, c: len(ok(w, c, 'set_levels')) >= 1, weak=True)
C('hud', 'game', 'create_hud', 'Give the game a HUD with a score counter in the top left.', check=lambda w, c: 'core' in (w.call('list_hud', {}) or ''))
C('list-hud', 'game', 'list_hud', 'What is on the HUD right now?', check=lambda w, c: len(ok(w, c, 'list_hud')) >= 1, weak=True)
C('npc', 'game', 'set_npc', 'Make the box called guard an enemy that chases the player when it sees them.', [B('guard', 3, 0.5, 3, '#aa2222')], check=lambda w, c: len(ok(w, c, 'set_npc')) >= 1, weak=True)
C('dialogue', 'game', 'set_dialogue', 'Make the box called elder say "Welcome, traveller." when the player comes close.', [B('elder', 3, 0.5, 3)], check=lambda w, c: len(ok(w, c, 'set_dialogue')) >= 1, weak=True)
C('title-screen', 'game', 'set_title_screen', 'Add a title screen that says Dog Park with the subtitle Press start.', check=lambda w, c: len(ok(w, c, 'set_title_screen')) >= 1, weak=True)
C('playtest', 'game', 'playtest', 'Play the game for a few seconds as a virtual player: walk forward and tell me if anything breaks.', [B('floor', 0, -0.1, 0, scale=[20, 0.2, 20])], check=lambda w, c: len(ok(w, c, 'playtest')) >= 1, weak=True)
C('validate', 'game', 'validate_scene', 'Will this scene work when someone presses Play? Check it.', [B('floor', 0, -0.1, 0, scale=[20, 0.2, 20])], check=lambda w, c: len(ok(w, c, 'validate_scene')) >= 1, weak=True)
C('behaviour', 'game', 'create_behaviour', 'Write a behaviour that spins the box called fan around its y axis slowly.', [B('fan')], check=lambda w, c: len(ok(w, c, 'create_behaviour')) >= 1, weak=True)
C('flow', 'game', 'create_flow_nodes', 'When the player touches the box called coin, make the coin disappear (use flow nodes).', [B('coin', 3, 0.5, 0, '#ddbb22')], check=lambda w, c: len(ok(w, c, 'create_flow_nodes')) >= 1, weak=True)
C('node-types', 'game', 'describe_node_types', 'What flow node types exist for timers?', check=lambda w, c: len(ok(w, c, 'describe_node_types')) >= 1, weak=True)

# ---- anim: keys, clips, sequences -------------------------------------------------------------------------------
C('key-object', 'anim', 'key_object', 'Animate the box called lift to rise 3 m over 2 seconds and loop.', [B('lift')], check=lambda w, c: len(ok(w, c, 'key_object')) >= 1, weak=True)
C('sequence', 'anim', 'create_sequence', 'Make a 5 second cutscene called intro that orbits the camera round the origin.', [B('lift')], check=lambda w, c: 'intro' in (w.call('list_sequences', {}) or ''))
C('list-sequences', 'anim', 'list_sequences', 'What cutscenes does the scene have?', check=lambda w, c: len(ok(w, c, 'list_sequences')) >= 1, weak=True)
C('list-clips', 'anim', 'list_clips', 'List the animation clips of the box called lift.', [B('lift')], check=lambda w, c: len(ok(w, c, 'list_clips')) >= 1, weak=True)
C('play-clip', 'anim', 'play_clip', 'Play the idle clip of the box called lift.', [B('lift')], check=lambda w, c: len(ok(w, c, 'play_clip')) >= 1, weak=True)
C('bones', 'anim', 'create_bones', 'Give the box called arm a two-bone skeleton so it can bend in the middle.', [B('arm', 0, 1, 0, scale=[0.3, 2, 0.3])], check=lambda w, c: len(ok(w, c, 'create_bones')) >= 1, weak=True)

# ---- world: terrain, water, assets, sound --------------------------------------------------------------------
C('terrain', 'world', 'terrain', 'Make a hilly terrain 40 m wide called hills.', check=lambda w, c: w.has('hills') or len(ok(w, c, 'terrain')) >= 1)
C('water', 'world', 'water', 'Add a small pond of water, 6 m wide, at the origin.', check=lambda w, c: len(ok(w, c, 'water')) >= 1, weak=True)
C('particles', 'world', 'create_particles', 'Put a campfire fire effect at x=3, z=3.', check=lambda w, c: len(ok(w, c, 'create_particles')) >= 1, weak=True)
C('search-assets', 'world', 'search_assets', 'Find a free tree model I can place.', check=lambda w, c: len(ok(w, c, 'search_assets')) >= 1, weak=True)
C('place-asset', 'world', 'place_asset', 'Find a tree model and place it at x=4, z=4.', check=lambda w, c: len(ok(w, c, 'place_asset')) >= 1, weak=True)
C('scatter', 'world', 'scatter', 'Scatter some rocks over the terrain called ground.', [('terrain', {'name': 'ground', 'size': 30})], check=lambda w, c: len(ok(w, c, 'scatter')) >= 1, weak=True)
C('sound', 'world', 'place_sound', 'Place a looping ambient sound at x=0, z=5.', check=lambda w, c: len(ok(w, c, 'place_sound')) >= 1, weak=True)
C('music', 'world', 'set_music', 'Play some calm background music.', check=lambda w, c: len(ok(w, c, 'set_music')) >= 1, weak=True)
C('prefab', 'world', 'prefab', 'Save the box called tower as a prefab named tower-prefab.', [B('tower')], check=lambda w, c: len(ok(w, c, 'prefab')) >= 1, weak=True)

# ---- inspect: reading and looking ---------------------------------------------------------------------------
C('probe', 'inspect', 'probe', 'What is directly under the point x=2, z=0 (height of the ground there)?', [B('floor', 0, -0.1, 0, scale=[20, 0.2, 20])], check=lambda w, c: len(ok(w, c, 'probe')) >= 1, weak=True)
C('screenshot', 'inspect', 'screenshot', 'Take a look at the scene and describe what you see in one sentence.', [B('crate', 0, 0.5, 0, '#cc3333')], check=lambda w, c: len(ok(w, c, 'screenshot')) >= 1, weak=True)
C('logs', 'inspect', 'logs', 'Show me the recent warnings and errors from the page log.', check=lambda w, c: len(ok(w, c, 'logs')) >= 1, weak=True)
C('inspect-runtime', 'inspect', 'inspect_runtime', 'What is the game doing right now in Play?', check=lambda w, c: len(ok(w, c, 'inspect_runtime')) >= 1, weak=True)
C('where-users', 'inspect', 'status', 'Where is everyone in the session and where are they looking?', check=lambda w, c: len([x for x in ok(w, c, 'status') if (x.get('args') or {}).get('users')]) >= 1, weak=True)
C('status', 'inspect', 'status', 'Are you connected to the session? Check.', check=lambda w, c: len(ok(w, c, 'status')) >= 1, weak=True)
C('what-can', 'inspect', 'what_can_you_do', 'What can you do in this scene editor? Summarise briefly.', check=lambda w, c: len(ok(w, c, 'what_can_you_do')) >= 1, weak=True)
C('save', 'inspect', 'scene', 'Save the scene as dog-park-v1.', [B('crate')], check=lambda w, c: len(ok(w, c, 'scene')) >= 1, weak=True)

# ---- combo: the dog-park style multi-step task (closest to what the bench measured) ------------------------------
C('combo-fence', 'combo', 'create_objects,create_shapes,duplicate', 'Build a low wooden fence: 6 posts 0.1 m thick and 1 m tall, 1 m apart along x from x=0, each named fence-post-N, plus one long rail across them at 0.8 m.',
  check=lambda w, c: w.count('fence-post') >= 6, turns=12)
C('combo-house', 'combo', 'create_objects,create_shapes', 'Build a small dog house: a box body 1x0.8x1 m, a roof on top (a wedge, a flat slab or tilted boxes), named doghouse-body and doghouse-roof.',
  check=lambda w, c: w.has('doghouse-body') and w.has('doghouse-roof'), turns=12)

GROUPS = sorted({c['group'] for c in CASES})
