import { type ActFn, ObjectId } from "lesan";
import { wareClass } from "../../../mod.ts";

export const updateRelationsFn: ActFn = async (body) => {
	const {
		set: { _id, activeRoleId: _activeRoleId, ...relations },
		get,
	} = body.details;

	const modelId = new ObjectId(_id);

	for (const [key, value] of Object.entries(relations)) {
		if (value) {
			await wareClass.addRelation({
				filters: { _id: modelId },
				relations: {
					[key]: {
						_ids: new ObjectId(value as string),
						relatedRelations: {},
					},
				},
				projection: get,
				replace: true,
			});
		}
	}

	return await wareClass.findOne({
		filters: { _id: modelId },
		projection: get,
	});
};
