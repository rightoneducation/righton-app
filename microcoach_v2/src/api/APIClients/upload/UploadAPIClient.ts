import { getUrl, uploadData } from "aws-amplify/storage";
import { BaseAPIClient, GraphQLOptions } from "../base/BaseAPIClient";
import {
  AssessmentType,
  CreateMicroCoachUploadMutation,
  CreateMicroCoachUploadMutationVariables,
  MicroCoachUploadsBySessionIdQuery,
  MicroCoachUploadsBySessionIdQueryVariables,
  UploadStatus,
} from "../../../AWSAPI";
import { createMicroCoachUpload } from "../../../graphql/mutations";
import { microCoachUploadsBySessionId } from "../../../graphql/queries";
import { IRecordUploadInput, ISavedUpload, IUploadAPIClient } from "./interfaces/IUploadAPIClient";

// Spaces and symbols in a teacher's file name would otherwise end up in the key.
const safeName = (name: string) => name.replace(/[^A-Za-z0-9._-]+/g, "_");

// The name back out of an uploadFile key: its last part, less the timestamp.
const nameFromKey = (key: string) =>
  (key.split("/").pop() ?? "").replace(/^\d+-/, "");

export class UploadAPIClient extends BaseAPIClient implements IUploadAPIClient {
  /*
   * The private prefix, not public/: the bucket grants guests read on public/,
   * and the responses sheet holds student work. The Lambda reads with its own
   * role, so any key the teacher can write, it can read.
   *
   * Uploads are never deleted: they are the backup if the pipeline fails, and
   * the MicroCoachUpload row records where each pair is.
   */
  async uploadFile(classroomId: string, file: File): Promise<string> {
    const result = await uploadData({
      path: ({ identityId }) =>
        `private/${identityId}/miu-uploads/${classroomId}/${Date.now()}-${safeName(file.name)}`,
      data: file,
      options: { contentType: file.type || undefined },
    }).result;
    return result.path;
  }

  /*
   * central_v2's pattern (awsUploadImagePrivate + profilePicPath): the picture
   * goes under the teacher's private prefix and the User row keeps its path.
   * Timestamped so a new picture never collides with a cached old one.
   */
  async uploadProfilePicture(file: File): Promise<string> {
    const result = await uploadData({
      path: ({ identityId }) =>
        `private/${identityId}/profile/${Date.now()}-${safeName(file.name)}`,
      data: file,
      options: { contentType: file.type || undefined },
    }).result;
    return result.path;
  }

  // central_v2 serves pictures through CloudFront; this app has no
  // distribution, so it signs a URL for the owner instead.
  async getFileUrl(path: string): Promise<string> {
    const { url } = await getUrl({ path, options: { expiresIn: 3600 } });
    return url.toString();
  }

  // cognitoId is left out: the owner rule fills it in from the signed-in user.
  async recordUpload(input: IRecordUploadInput): Promise<string> {
    const variables: CreateMicroCoachUploadMutationVariables = {
      // Cast: weekLabel is new in the schema, and the generated input type
      // only carries it once codegen has run after the push.
      input: {
        ...input,
        status: UploadStatus.RECEIVED,
      } as CreateMicroCoachUploadMutationVariables['input'],
    };
    const res = await this.mutateGraphQL<CreateMicroCoachUploadMutation>(
      createMicroCoachUpload,
      variables as unknown as GraphQLOptions,
    );
    const id = res?.data?.createMicroCoachUpload?.id;
    if (!id) throw new Error("createMicroCoachUpload returned no row");
    return id;
  }

  async getLatestReassessUpload(sessionId: string): Promise<ISavedUpload | null> {
    const variables: MicroCoachUploadsBySessionIdQueryVariables = { sessionId };
    const res = await this.callGraphQL<MicroCoachUploadsBySessionIdQuery>(
      microCoachUploadsBySessionId,
      variables as unknown as GraphQLOptions,
    );
    const [latest] = (res?.data?.microCoachUploadsBySessionId?.items ?? [])
      .flatMap((row) =>
        row?.assessmentType === AssessmentType.POST_PPQ ? [row] : [],
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!latest) return null;
    return {
      weekStart: latest.weekStart ?? null,
      docxName: nameFromKey(latest.docxKey),
      xlsxName: nameFromKey(latest.xlsxKey),
    };
  }
}
