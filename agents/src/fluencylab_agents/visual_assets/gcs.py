from __future__ import annotations

from google.cloud import storage

from fluencylab_agents.visual_assets.publisher import CACHE_CONTROL


class GcsWebpStorage:
    def __init__(self, project_id: str, bucket_name: str) -> None:
        self._bucket = storage.Client(project=project_id).bucket(bucket_name)

    def upload_webp(self, object_path: str, data: bytes) -> None:
        blob = self._bucket.blob(object_path)
        blob.cache_control = CACHE_CONTROL
        blob.upload_from_string(data, content_type="image/webp")
