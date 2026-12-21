import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three'

export async function importStepModel(contents: ArrayBuffer): Promise<Group> {
  const [importerModule, wasmModule] = await Promise.all([
    import('occt-import-js'),
    import('occt-import-js/dist/occt-import-js.wasm?url'),
  ])
  const importer = await importerModule.default({
    locateFile: () => wasmModule.default,
  })
  const result = importer.ReadStepFile(new Uint8Array(contents), {
    linearUnit: 'millimeter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.001,
    angularDeflection: 0.5,
  })

  if (!result.success || result.meshes.length === 0) {
    throw new Error('Le fichier STEP ne contient aucune géométrie exploitable.')
  }

  const group = new Group()
  for (const importedMesh of result.meshes) {
    const positions = new Float32Array(importedMesh.attributes.position.array)
    const indices = new Uint32Array(importedMesh.index.array)
    if (positions.length === 0 || indices.length === 0) {
      throw new Error('Une pièce du fichier STEP ne contient pas de triangles.')
    }

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    if (importedMesh.attributes.normal) {
      geometry.setAttribute(
        'normal',
        new BufferAttribute(new Float32Array(importedMesh.attributes.normal.array), 3),
      )
    } else {
      geometry.computeVertexNormals()
    }
    geometry.setIndex(new BufferAttribute(indices, 1))

    const [red, green, blue] = importedMesh.color ?? [0.57, 0.66, 0.75]
    const material = new MeshStandardMaterial({
      color: new Color(red, green, blue),
      metalness: 0.18,
      roughness: 0.5,
    })
    const mesh = new Mesh(geometry, material)
    mesh.name = importedMesh.name ?? 'Pièce STEP'
    group.add(mesh)
  }

  return group
}
