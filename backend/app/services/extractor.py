import zipfile
import re
import yaml
import json
import logging
from typing import List, Dict, Optional, Tuple, Any
from app.schemas.schemas import ArchitectureImport, ImportProject, ImportService, ImportDependency, ExtractionEvidence

logger = logging.getLogger(__name__)

MAX_UNCOMPRESSED_SIZE = 50 * 1024 * 1024  # 50 MB
MAX_FILES = 10000

IGNORE_DIRS = {
    "node_modules", "venv", ".venv", "env", ".env", ".git", 
    "__pycache__", "build", "dist", "coverage", ".idea", ".vscode"
}

class ExtractorException(Exception):
    pass

def is_ignored_path(path_str: str) -> bool:
    parts = path_str.split('/')
    for part in parts:
        if part in IGNORE_DIRS:
            return True
        if part.startswith('.') and part != '.' and part != '..':
            # Ignore hidden directories like .github
            return True
    return False

def check_security_limits(zip_ref: zipfile.ZipFile):
    uncompressed_size = 0
    file_count = 0
    
    for info in zip_ref.infolist():
        if ".." in info.filename or info.filename.startswith("/"):
            raise ExtractorException(f"Path traversal detected in ZIP: {info.filename}")
            
        if not info.is_dir():
            file_count += 1
            uncompressed_size += info.file_size
            
            if file_count > MAX_FILES:
                raise ExtractorException(f"Too many files in ZIP (max {MAX_FILES})")
            if uncompressed_size > MAX_UNCOMPRESSED_SIZE:
                raise ExtractorException(f"Total uncompressed size exceeds limit (max {MAX_UNCOMPRESSED_SIZE} bytes)")

def parse_docker_compose(content: str, source_file: str) -> Tuple[List[ImportService], List[ImportDependency]]:
    services = []
    dependencies = []
    
    try:
        parsed = yaml.safe_load(content)
        if not parsed or 'services' not in parsed:
            return services, dependencies
            
        compose_services = parsed['services']
        
        for svc_name, svc_config in compose_services.items():
            if not isinstance(svc_config, dict):
                continue
                
            # Detect DBs
            image = svc_config.get('image', '').lower()
            svc_type = 'Web Service'
            if any(db in image for db in ['postgres', 'mysql', 'mongo', 'redis', 'mariadb', 'elasticsearch', 'cassandra']):
                svc_type = 'Database'
            
            evidence = ExtractionEvidence(
                confidence="HIGH",
                sources=[source_file],
                pattern=f"Docker Compose service '{svc_name}'",
                method="Docker Compose Parsing"
            )
            
            services.append(ImportService(
                id=svc_name,
                name=svc_name,
                type=svc_type,
                technology=image.split(':')[0] if image else None,
                metadata=evidence
            ))
            
            # Extract dependencies via depends_on
            depends_on = svc_config.get('depends_on', [])
            if isinstance(depends_on, list):
                for dep in depends_on:
                    dep_evidence = ExtractionEvidence(
                        confidence="HIGH",
                        sources=[source_file],
                        pattern=f"depends_on: {dep}",
                        method="Docker Compose Parsing"
                    )
                    dependencies.append(ImportDependency(
                        source=svc_name,
                        target=dep,
                        metadata=dep_evidence
                    ))
            elif isinstance(depends_on, dict):
                for dep in depends_on.keys():
                    dep_evidence = ExtractionEvidence(
                        confidence="HIGH",
                        sources=[source_file],
                        pattern=f"depends_on: {dep}",
                        method="Docker Compose Parsing"
                    )
                    dependencies.append(ImportDependency(
                        source=svc_name,
                        target=dep,
                        metadata=dep_evidence
                    ))
                    
    except Exception as e:
        logger.warning(f"Failed to parse docker compose: {str(e)}")
        
    return services, dependencies

def extract_from_zip(zip_file_obj, project_name: str) -> ArchitectureImport:
    try:
        with zipfile.ZipFile(zip_file_obj, 'r') as zip_ref:
            check_security_limits(zip_ref)
            
            services_map: Dict[str, ImportService] = {}
            dependencies: List[ImportDependency] = []
            
            # Read files into memory
            files_content = {}
            for info in zip_ref.infolist():
                if info.is_dir() or is_ignored_path(info.filename):
                    continue
                
                # Only read relevant extensions for source analysis to save memory
                ext = info.filename.split('.')[-1].lower()
                if ext in ['yml', 'yaml', 'json', 'js', 'ts', 'py', 'txt'] or 'Dockerfile' in info.filename:
                    try:
                        content = zip_ref.read(info.filename).decode('utf-8')
                        files_content[info.filename] = content
                    except UnicodeDecodeError:
                        pass # Ignore binary files that slipped through
            
            # Phase 1: High Confidence (Docker Compose)
            compose_files = [f for f in files_content.keys() if f.endswith('docker-compose.yml') or f.endswith('docker-compose.yaml')]
            for compose_file in compose_files:
                svcs, deps = parse_docker_compose(files_content[compose_file], compose_file)
                for s in svcs:
                    services_map[s.id] = s
                dependencies.extend(deps)
                
            # Phase 2: Medium/Low Confidence (Package managers, directories)
            # If we already have docker-compose services, we try to map directories to them.
            # If no docker-compose, we use package.json/requirements.txt as service roots.
            
            for file_path, content in files_content.items():
                if file_path.endswith('package.json'):
                    try:
                        pkg = json.loads(content)
                        svc_name = pkg.get('name', file_path.split('/')[0] if '/' in file_path else 'frontend')
                        
                        # Avoid duplicating if docker-compose already found it
                        if svc_name not in services_map:
                            services_map[svc_name] = ImportService(
                                id=svc_name,
                                name=svc_name,
                                type='Web Service',
                                technology='Node.js',
                                metadata=ExtractionEvidence(
                                    confidence="MEDIUM",
                                    sources=[file_path],
                                    pattern="package.json found",
                                    method="Package manifest parsing"
                                )
                            )
                    except json.JSONDecodeError:
                        continue
                        
                elif file_path.endswith('requirements.txt'):
                    svc_name = file_path.split('/')[0] if '/' in file_path else 'backend'
                    if svc_name not in services_map:
                        services_map[svc_name] = ImportService(
                            id=svc_name,
                            name=svc_name,
                            type='API Service',
                            technology='Python',
                            metadata=ExtractionEvidence(
                                confidence="MEDIUM",
                                sources=[file_path],
                                pattern="requirements.txt found",
                                method="Package manifest parsing"
                            )
                        )
            
            # Phase 3: Heuristic Dependency Scanning (Medium/Low)
            # Search for http:// references in js/ts/py files
            http_regex = re.compile(r'http[s]?://([a-zA-Z0-9_-]+)')
            db_regex = re.compile(r'(postgres|mysql|mongodb|redis)://')
            
            for file_path, content in files_content.items():
                if file_path.endswith(('.js', '.ts', '.py')):
                    # Infer source service based on directory
                    source_svc = file_path.split('/')[0] if '/' in file_path else 'unknown'
                    
                    if source_svc in services_map:
                        # Find HTTP calls
                        for match in http_regex.finditer(content):
                            target = match.group(1)
                            if target != 'localhost' and target in services_map:
                                # We only add if it targets a known service to avoid external URLs
                                # Check if dependency already exists to avoid dupes
                                existing = any(d.source == source_svc and d.target == target for d in dependencies)
                                if not existing:
                                    dependencies.append(ImportDependency(
                                        source=source_svc,
                                        target=target,
                                        metadata=ExtractionEvidence(
                                            confidence="MEDIUM",
                                            sources=[file_path],
                                            pattern=f"HTTP call to {target}",
                                            method="Regex Source Scanning"
                                        )
                                    ))
                        
                        # Find DB connections
                        for match in db_regex.finditer(content):
                            db_type = match.group(1)
                            target = f"{db_type}-db"
                            # We found a DB URL, but we don't know the exact target service if not in compose.
                            # We create a generic DB service if it doesn't exist
                            if target not in services_map:
                                services_map[target] = ImportService(
                                    id=target,
                                    name=f"Unknown Database ({db_type})",
                                    type='Database',
                                    technology=db_type,
                                    metadata=ExtractionEvidence(
                                        confidence="LOW",
                                        sources=[file_path],
                                        pattern="Database connection string",
                                        method="Regex Source Scanning"
                                    )
                                )
                            
                            existing = any(d.source == source_svc and d.target == target for d in dependencies)
                            if not existing:
                                dependencies.append(ImportDependency(
                                    source=source_svc,
                                    target=target,
                                    metadata=ExtractionEvidence(
                                        confidence="LOW",
                                        sources=[file_path],
                                        pattern="Database URL usage",
                                        method="Regex Source Scanning"
                                    )
                                ))
            
            # Return final structure
            return ArchitectureImport(
                project=ImportProject(name=project_name),
                services=list(services_map.values()),
                dependencies=dependencies
            )
            
    except zipfile.BadZipFile:
        raise ExtractorException("Invalid ZIP file format")
