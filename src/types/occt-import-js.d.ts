declare module 'occt-import-js' {
  export interface OcctImportMesh {
    name?: string
    color?: [number, number, number]
    attributes: {
      position: { array: number[] }
      normal?: { array: number[] }
    }
    index: { array: number[] }
  }

  export interface OcctImportResult {
    success: boolean
    meshes: OcctImportMesh[]
  }

  export interface OcctImportApi {
    ReadStepFile(
      content: Uint8Array,
      parameters: {
        linearUnit: 'millimeter'
        linearDeflectionType: 'bounding_box_ratio'
        linearDeflection: number
        angularDeflection: number
      },
    ): OcctImportResult
  }

  export default function occtImportJs(options?: {
    locateFile?: (path: string, scriptDirectory: string) => string
  }): Promise<OcctImportApi>
}
