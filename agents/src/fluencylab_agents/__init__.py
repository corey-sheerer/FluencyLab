"""Shared Vertex AI agent runtime and offline batch jobs for FluencyLab.

services/api remains the sole runtime caller of these Vertex AI agents; the browser
never calls Vertex models directly.
"""
