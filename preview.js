/**
 * Side-by-side Source / Sanitized 3MF preview using Three.js WebGL with an
 * automatic 2D Canvas fallback when WebGL is unavailable or lost.
 * Orbit is implemented here so we do not depend on THREE.OrbitControls,
 * which modern Three UMD builds no longer attach.
 */
(function (root) {
    "use strict";

    let views = [];
    let syncing = false;
    let rafId = 0;
    let resizeBound = false;

    function requestRender() {
        if (rafId || !views.length) return;
        rafId = requestAnimationFrame(tick);
    }

    function onWindowResize() {
        resizeViews();
        requestRender();
    }

    function createOrbitControls(camera, domElement) {
        const target = new THREE.Vector3();
        const spherical = new THREE.Spherical();
        const sphericalDelta = new THREE.Spherical();
        const panOffset = new THREE.Vector3();
        const offset = new THREE.Vector3();
        const lastPosition = new THREE.Vector3();
        const lastTarget = new THREE.Vector3();
        const rotateStart = new THREE.Vector2();
        const panStart = new THREE.Vector2();
        const changeListeners = [];
        const quat = new THREE.Quaternion().setFromUnitVectors(camera.up, new THREE.Vector3(0, 1, 0));
        const quatInverse = quat.clone().invert();
        let scale = 1;
        let state = 0;
        let pointerId = null;

        function notify() {
            changeListeners.forEach((fn) => fn());
        }

        function pan(deltaX, deltaY) {
            offset.copy(camera.position).sub(target);
            const targetDistance = offset.length() * Math.tan((camera.fov / 2) * Math.PI / 180);
            const panLeft = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
            panLeft.multiplyScalar(-2 * deltaX * targetDistance / (domElement.clientHeight || 1));
            const panUp = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
            panUp.multiplyScalar(2 * deltaY * targetDistance / (domElement.clientHeight || 1));
            panOffset.add(panLeft).add(panUp);
        }

        function onPointerDown(event) {
            if (pointerId !== null) return;
            pointerId = event.pointerId;
            if (domElement.setPointerCapture) {
                try {
                    domElement.setPointerCapture(pointerId);
                } catch (_) {
                    /* ignore synthetic pointer errors */
                }
            }
            if (event.button === 2 || event.button === 1 || event.shiftKey) {
                state = 2;
                panStart.set(event.clientX, event.clientY);
            } else {
                state = 1;
                rotateStart.set(event.clientX, event.clientY);
            }
        }

        function onPointerMove(event) {
            if (event.pointerId !== pointerId) return;
            if (state === 1) {
                const height = domElement.clientHeight || 1;
                sphericalDelta.theta -= (2 * Math.PI * (event.clientX - rotateStart.x)) / height;
                sphericalDelta.phi -= (2 * Math.PI * (event.clientY - rotateStart.y)) / height;
                rotateStart.set(event.clientX, event.clientY);
                requestRender();
            } else if (state === 2) {
                pan(event.clientX - panStart.x, event.clientY - panStart.y);
                panStart.set(event.clientX, event.clientY);
                requestRender();
            }
        }

        function onPointerUp(event) {
            if (event.pointerId !== pointerId) return;
            pointerId = null;
            state = 0;
            if (domElement.releasePointerCapture) {
                try {
                    domElement.releasePointerCapture(event.pointerId);
                } catch (_) {
                    /* already released */
                }
            }
        }

        function onWheel(event) {
            event.preventDefault();
            scale *= event.deltaY > 0 ? 1.12 : 0.88;
            requestRender();
        }

        function onContextMenu(event) {
            event.preventDefault();
        }

        domElement.addEventListener("pointerdown", onPointerDown);
        domElement.addEventListener("pointermove", onPointerMove);
        domElement.addEventListener("pointerup", onPointerUp);
        domElement.addEventListener("pointercancel", onPointerUp);
        domElement.addEventListener("wheel", onWheel, { passive: false });
        domElement.addEventListener("contextmenu", onContextMenu);
        domElement.style.touchAction = "none";
        domElement.style.cursor = "grab";

        return {
            target,
            enableDamping: true,
            dampingFactor: 0.08,
            addEventListener(type, fn) {
                if (type === "change") changeListeners.push(fn);
            },
            syncSnapshot() {
                lastPosition.copy(camera.position);
                lastTarget.copy(target);
            },
            update() {
                const damping = this.enableDamping ? this.dampingFactor : 1;
                offset.copy(camera.position).sub(target);
                offset.applyQuaternion(quat);
                spherical.setFromVector3(offset);
                spherical.theta += sphericalDelta.theta * damping;
                spherical.phi += sphericalDelta.phi * damping;
                spherical.radius = Math.max(0.1, spherical.radius * scale);
                spherical.phi = Math.max(0.01, Math.min(Math.PI - 0.01, spherical.phi));
                spherical.makeSafe();
                if (this.enableDamping) {
                    sphericalDelta.theta *= 1 - this.dampingFactor;
                    sphericalDelta.phi *= 1 - this.dampingFactor;
                    target.addScaledVector(panOffset, this.dampingFactor);
                    panOffset.multiplyScalar(1 - this.dampingFactor);
                    if (Math.abs(sphericalDelta.theta) < 1e-6) sphericalDelta.theta = 0;
                    if (Math.abs(sphericalDelta.phi) < 1e-6) sphericalDelta.phi = 0;
                    if (panOffset.lengthSq() < 1e-10) panOffset.set(0, 0, 0);
                } else {
                    sphericalDelta.set(0, 0, 0);
                    target.add(panOffset);
                    panOffset.set(0, 0, 0);
                }
                scale = 1;
                offset.setFromSpherical(spherical);
                offset.applyQuaternion(quatInverse);
                camera.position.copy(target).add(offset);
                camera.lookAt(target);
                const changed =
                    lastPosition.distanceToSquared(camera.position) > 1e-8 ||
                    lastTarget.distanceToSquared(target) > 1e-8;
                if (changed) {
                    lastPosition.copy(camera.position);
                    lastTarget.copy(target);
                    notify();
                }
                const settling =
                    sphericalDelta.theta !== 0 ||
                    sphericalDelta.phi !== 0 ||
                    panOffset.lengthSq() > 0;
                return changed || settling;
            },
            dispose() {
                domElement.removeEventListener("pointerdown", onPointerDown);
                domElement.removeEventListener("pointermove", onPointerMove);
                domElement.removeEventListener("pointerup", onPointerUp);
                domElement.removeEventListener("pointercancel", onPointerUp);
                domElement.removeEventListener("wheel", onWheel);
                domElement.removeEventListener("contextmenu", onContextMenu);
            }
        };
    }

    function disposeMaterial(material) {
        if (!material) return;
        if (Array.isArray(material)) {
            material.forEach((m) => {
                if (m && typeof m.dispose === "function") m.dispose();
            });
            return;
        }
        if (typeof material.dispose === "function") material.dispose();
    }

    function disposeViews() {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
        if (resizeBound) {
            window.removeEventListener("resize", onWindowResize);
            resizeBound = false;
        }
        views.forEach((view) => {
            if (view.controls) view.controls.dispose();
            if (view.renderer) {
                view.renderer.dispose();
            }
            if (view.scene) {
                view.scene.traverse((obj) => {
                    if (obj.geometry) obj.geometry.dispose();
                    if (obj.material) disposeMaterial(obj.material);
                });
            }
        });
        views = [];
    }

    function isWebGLHealthy() {
        if (typeof THREE === "undefined") return false;
        try {
            const probe = document.createElement("canvas");
            const gl =
                probe.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
                probe.getContext("webgl", { failIfMajorPerformanceCaveat: false }) ||
                probe.getContext("experimental-webgl");
            if (!gl || (typeof gl.isContextLost === "function" && gl.isContextLost())) {
                return false;
            }
            const vHigh = gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.HIGH_FLOAT);
            const fHigh = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
            const vMed = gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.MEDIUM_FLOAT);
            const fMed = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.MEDIUM_FLOAT);
            return Boolean(vHigh && fHigh && vMed && fMed);
        } catch (_) {
            return false;
        }
    }

    function createWebGLRenderer(canvas) {
        const attempts = [
            { canvas, antialias: true, alpha: false, powerPreference: "default" },
            { canvas, antialias: false, alpha: false, powerPreference: "default" }
        ];
        let lastError = null;
        for (let i = 0; i < attempts.length; i++) {
            try {
                const renderer = new THREE.WebGLRenderer(attempts[i]);
                const gl = renderer.getContext();
                if (!gl || (typeof gl.isContextLost === "function" && gl.isContextLost())) {
                    renderer.dispose();
                    continue;
                }
                return renderer;
            } catch (err) {
                lastError = err;
            }
        }
        throw lastError || new Error("WebGL context unavailable.");
    }

    function fitCamera(camera, controls, object) {
        const box = new THREE.Box3().setFromObject(object);
        if (!isFinite(box.min.x)) {
            camera.position.set(40, 30, 40);
            controls.target.set(0, 0, 0);
            controls.update();
            return;
        }
        const center = box.getCenter(new THREE.Vector3());
        const size = Math.max(box.getSize(new THREE.Vector3()).length(), 1);
        camera.position.set(center.x + size * 0.85, center.y + size * 0.65, center.z + size * 0.85);
        controls.target.copy(center);
        camera.near = Math.max(size / 200, 0.01);
        camera.far = size * 40;
        camera.updateProjectionMatrix();
        controls.update();
    }

    function buildScene(meshes) {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0f172a);
        scene.add(new THREE.AmbientLight(0xffffff, 0.55));
        const key = new THREE.DirectionalLight(0xffffff, 0.85);
        key.position.set(40, 80, 50);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0x93c5fd, 0.35);
        fill.position.set(-50, 20, -30);
        scene.add(fill);

        const group = new THREE.Group();
        group.rotation.x = -Math.PI / 2;
        meshes.forEach((mesh) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
            geometry.setAttribute("color", new THREE.Float32BufferAttribute(mesh.colors, 3));
            geometry.computeVertexNormals();
            const material = new THREE.MeshStandardMaterial({
                vertexColors: true,
                metalness: 0.05,
                roughness: 0.55,
                side: THREE.DoubleSide
            });
            group.add(new THREE.Mesh(geometry, material));
        });
        scene.add(group);
        group.updateMatrixWorld(true);
        return { scene, model: group };
    }

    function createWebGLView(canvas, meshes) {
        const renderer = createWebGLRenderer(canvas);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        const width = canvas.clientWidth || 360;
        const height = canvas.clientHeight || 256;
        renderer.setSize(width, height, false);
        const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 2000);
        const controls = createOrbitControls(camera, canvas);
        const built = buildScene(meshes);
        fitCamera(camera, controls, built.model);
        return {
            kind: "webgl",
            canvas,
            renderer,
            camera,
            controls,
            scene: built.scene,
            dirty: true,
            resize() {
                const w = canvas.clientWidth || 360;
                const h = canvas.clientHeight || 256;
                renderer.setSize(w, h, false);
                camera.aspect = w / h;
                camera.updateProjectionMatrix();
                this.dirty = true;
            },
            render() {
                const moving = controls.update();
                if (this.dirty || moving) {
                    renderer.render(built.scene, camera);
                    this.dirty = false;
                }
                return moving;
            },
            syncFromView(source) {
                camera.position.copy(source.camera.position);
                camera.quaternion.copy(source.camera.quaternion);
                controls.target.copy(source.controls.target);
                camera.updateProjectionMatrix();
                controls.syncSnapshot();
                this.dirty = true;
            }
        };
    }

    function ensure2DCanvas(canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) return { canvas, ctx };
        const fresh = canvas.cloneNode(false);
        if (canvas.parentNode) {
            canvas.parentNode.replaceChild(fresh, canvas);
        }
        return { canvas: fresh, ctx: fresh.getContext("2d") };
    }

    function buildCanvas2DTris(meshes) {
        let totalTris = 0;
        for (let i = 0; i < meshes.length; i++) {
            totalTris += Math.floor(meshes[i].positions.length / 9);
        }
        const stride = totalTris > 6000 ? Math.ceil(totalTris / 6000) : 1;
        const tris = [];
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

        for (let m = 0; m < meshes.length; m++) {
            const pos = meshes[m].positions;
            const col = meshes[m].colors;
            const count = Math.floor(pos.length / 9);
            for (let t = 0; t < count; t++) {
                const o = t * 9;
                // Rotate -PI/2 around X to match Three.js Y-up preview orientation: (x, z, -y)
                const x0 = pos[o], y0 = pos[o + 2], z0 = -pos[o + 1];
                const x1 = pos[o + 3], y1 = pos[o + 5], z1 = -pos[o + 4];
                const x2 = pos[o + 6], y2 = pos[o + 8], z2 = -pos[o + 7];

                if (x0 < minX) minX = x0;
                if (y0 < minY) minY = y0;
                if (z0 < minZ) minZ = z0;
                if (x0 > maxX) maxX = x0;
                if (y0 > maxY) maxY = y0;
                if (z0 > maxZ) maxZ = z0;

                if (x1 < minX) minX = x1;
                if (y1 < minY) minY = y1;
                if (z1 < minZ) minZ = z1;
                if (x1 > maxX) maxX = x1;
                if (y1 > maxY) maxY = y1;
                if (z1 > maxZ) maxZ = z1;

                if (x2 < minX) minX = x2;
                if (y2 < minY) minY = y2;
                if (z2 < minZ) minZ = z2;
                if (x2 > maxX) maxX = x2;
                if (y2 > maxY) maxY = y2;
                if (z2 > maxZ) maxZ = z2;

                if (t % stride !== 0) continue;

                const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
                const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
                let nx = uy * vz - uz * vy;
                let ny = uz * vx - ux * vz;
                let nz = ux * vy - uy * vx;
                const nLen = Math.hypot(nx, ny, nz) || 1;
                nx /= nLen;
                ny /= nLen;
                nz /= nLen;

                // Key light direction normalized (~[40, 80, 50])
                const shade = 0.45 + 0.55 * Math.abs(nx * 0.39 + ny * 0.78 + nz * 0.49);
                const r = Math.min(255, Math.round((col[o] || 0.7) * 255 * shade));
                const g = Math.min(255, Math.round((col[o + 1] || 0.7) * 255 * shade));
                const b = Math.min(255, Math.round((col[o + 2] || 0.7) * 255 * shade));

                tris.push({
                    x0, y0, z0, x1, y1, z1, x2, y2, z2,
                    color: "rgb(" + r + "," + g + "," + b + ")"
                });
            }
        }

        const hasBounds = isFinite(minX);
        const center = hasBounds
            ? [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5]
            : [0, 0, 0];
        const size = hasBounds
            ? Math.max(Math.hypot(maxX - minX, maxY - minY, maxZ - minZ), 1)
            : 40;
        return { tris, center, size };
    }

    function createCanvas2DView(origCanvas, meshes) {
        const ensured = ensure2DCanvas(origCanvas);
        const canvas = ensured.canvas;
        const ctx = ensured.ctx;
        if (!ctx) {
            throw new Error("2D canvas context unavailable.");
        }

        const model = buildCanvas2DTris(meshes);
        const cam = {
            target: model.center.slice(),
            theta: Math.PI / 4,
            phi: Math.atan2(Math.hypot(0.85, 0.85), 0.65),
            radius: model.size * 1.37
        };
        const changeListeners = [];
        let pointerId = null;
        let state = 0;
        let lastX = 0;
        let lastY = 0;
        let dpr = 1;
        let cssW = 360;
        let cssH = 256;

        function notify() {
            changeListeners.forEach((fn) => fn());
        }

        function onPointerDown(event) {
            if (pointerId !== null) return;
            pointerId = event.pointerId;
            state = event.button === 2 || event.button === 1 || event.shiftKey ? 2 : 1;
            lastX = event.clientX;
            lastY = event.clientY;
            if (canvas.setPointerCapture) {
                try {
                    canvas.setPointerCapture(pointerId);
                } catch (_) {
                    /* ignore */
                }
            }
        }

        function onPointerMove(event) {
            if (event.pointerId !== pointerId) return;
            const dx = event.clientX - lastX;
            const dy = event.clientY - lastY;
            lastX = event.clientX;
            lastY = event.clientY;
            if (state === 1) {
                const h = cssH || 1;
                cam.theta -= (2 * Math.PI * dx) / h;
                cam.phi = Math.max(0.05, Math.min(Math.PI - 0.05, cam.phi - (2 * Math.PI * dy) / h));
            } else if (state === 2) {
                const panScale = (cam.radius * 0.7) / (cssH || 1);
                const sinT = Math.sin(cam.theta);
                const cosT = Math.cos(cam.theta);
                cam.target[0] -= dx * cosT * panScale;
                cam.target[2] += dx * sinT * panScale;
                cam.target[1] += dy * panScale;
            }
            view.dirty = true;
            notify();
            requestRender();
        }

        function onPointerUp(event) {
            if (event.pointerId !== pointerId) return;
            pointerId = null;
            state = 0;
        }

        function onWheel(event) {
            event.preventDefault();
            cam.radius = Math.max(0.5, cam.radius * (event.deltaY > 0 ? 1.12 : 0.88));
            view.dirty = true;
            notify();
            requestRender();
        }

        function onContextMenu(event) {
            event.preventDefault();
        }

        canvas.addEventListener("pointerdown", onPointerDown);
        canvas.addEventListener("pointermove", onPointerMove);
        canvas.addEventListener("pointerup", onPointerUp);
        canvas.addEventListener("pointercancel", onPointerUp);
        canvas.addEventListener("wheel", onWheel, { passive: false });
        canvas.addEventListener("contextmenu", onContextMenu);
        canvas.style.touchAction = "none";
        canvas.style.cursor = "grab";

        const view = {
            kind: "canvas2d",
            canvas,
            cam,
            dirty: true,
            controls: {
                addEventListener(type, fn) {
                    if (type === "change") changeListeners.push(fn);
                },
                dispose() {
                    canvas.removeEventListener("pointerdown", onPointerDown);
                    canvas.removeEventListener("pointermove", onPointerMove);
                    canvas.removeEventListener("pointerup", onPointerUp);
                    canvas.removeEventListener("pointercancel", onPointerUp);
                    canvas.removeEventListener("wheel", onWheel);
                    canvas.removeEventListener("contextmenu", onContextMenu);
                }
            },
            resize() {
                dpr = Math.min(window.devicePixelRatio || 1, 2);
                cssW = canvas.clientWidth || 360;
                cssH = canvas.clientHeight || 256;
                canvas.width = Math.round(cssW * dpr);
                canvas.height = Math.round(cssH * dpr);
                this.dirty = true;
            },
            render() {
                if (!this.dirty) return false;
                this.dirty = false;

                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.fillStyle = "#0f172a";
                ctx.fillRect(0, 0, cssW, cssH);

                if (!model.tris.length) return false;

                const sinP = Math.sin(cam.phi);
                const cosP = Math.cos(cam.phi);
                const sinT = Math.sin(cam.theta);
                const cosT = Math.cos(cam.theta);
                const eyeX = cam.target[0] + cam.radius * sinP * sinT;
                const eyeY = cam.target[1] + cam.radius * cosP;
                const eyeZ = cam.target[2] + cam.radius * sinP * cosT;

                // Camera basis (right, up, forward-toward-target)
                let fx = cam.target[0] - eyeX;
                let fy = cam.target[1] - eyeY;
                let fz = cam.target[2] - eyeZ;
                const fLen = Math.hypot(fx, fy, fz) || 1;
                fx /= fLen;
                fy /= fLen;
                fz /= fLen;

                // right = normalize(forward x [0,1,0])
                let rx = -fz;
                let ry = 0;
                let rz = fx;
                const rLen = Math.hypot(rx, rz) || 1;
                rx /= rLen;
                rz /= rLen;

                // up = right x forward
                const ux = ry * fz - rz * fy;
                const uy = rz * fx - rx * fz;
                const uz = rx * fy - ry * fx;

                const focal = (cssH * 0.5) / Math.tan((20 * Math.PI) / 180);
                const halfW = cssW * 0.5;
                const halfH = cssH * 0.5;
                const drawList = [];

                for (let i = 0; i < model.tris.length; i++) {
                    const t = model.tris[i];
                    const dx0 = t.x0 - eyeX, dy0 = t.y0 - eyeY, dz0 = t.z0 - eyeZ;
                    const z0 = dx0 * fx + dy0 * fy + dz0 * fz;
                    if (z0 <= 0.05) continue;

                    const dx1 = t.x1 - eyeX, dy1 = t.y1 - eyeY, dz1 = t.z1 - eyeZ;
                    const z1 = dx1 * fx + dy1 * fy + dz1 * fz;
                    if (z1 <= 0.05) continue;

                    const dx2 = t.x2 - eyeX, dy2 = t.y2 - eyeY, dz2 = t.z2 - eyeZ;
                    const z2 = dx2 * fx + dy2 * fy + dz2 * fz;
                    if (z2 <= 0.05) continue;

                    const sx0 = halfW + ((dx0 * rx + dy0 * ry + dz0 * rz) * focal) / z0;
                    const sy0 = halfH - ((dx0 * ux + dy0 * uy + dz0 * uz) * focal) / z0;
                    const sx1 = halfW + ((dx1 * rx + dy1 * ry + dz1 * rz) * focal) / z1;
                    const sy1 = halfH - ((dx1 * ux + dy1 * uy + dz1 * uz) * focal) / z1;
                    const sx2 = halfW + ((dx2 * rx + dy2 * ry + dz2 * rz) * focal) / z2;
                    const sy2 = halfH - ((dx2 * ux + dy2 * uy + dz2 * uz) * focal) / z2;

                    drawList.push({
                        depth: (z0 + z1 + z2) * 0.3333333,
                        sx0, sy0, sx1, sy1, sx2, sy2,
                        color: t.color
                    });
                }

                drawList.sort((a, b) => b.depth - a.depth);
                for (let i = 0; i < drawList.length; i++) {
                    const d = drawList[i];
                    ctx.beginPath();
                    ctx.moveTo(d.sx0, d.sy0);
                    ctx.lineTo(d.sx1, d.sy1);
                    ctx.lineTo(d.sx2, d.sy2);
                    ctx.closePath();
                    ctx.fillStyle = d.color;
                    ctx.fill();
                }
                return false;
            },
            syncFromView(source) {
                cam.theta = source.cam.theta;
                cam.phi = source.cam.phi;
                cam.radius = source.cam.radius;
                cam.target[0] = source.cam.target[0];
                cam.target[1] = source.cam.target[1];
                cam.target[2] = source.cam.target[2];
                this.dirty = true;
            }
        };
        return view;
    }

    function syncFrom(source) {
        if (syncing) return;
        syncing = true;
        views.forEach((view) => {
            if (view === source) return;
            view.syncFromView(source);
        });
        syncing = false;
        requestRender();
    }

    function resizeViews() {
        views.forEach((view) => view.resize());
    }

    function tick() {
        rafId = 0;
        let keepAnimating = false;
        views.forEach((view) => {
            if (view.render()) keepAnimating = true;
        });
        if (keepAnimating) {
            requestRender();
        }
    }

    function renderPair(sourceCanvas, sanitizedCanvas, sourcePreview, sanitizedPreview) {
        disposeViews();
        const srcMeshes = (sourcePreview && sourcePreview.meshes) || [];
        const dstMeshes = (sanitizedPreview && sanitizedPreview.meshes) || [];
        let mode = "webgl";

        if (isWebGLHealthy()) {
            try {
                views = [
                    createWebGLView(sourceCanvas, srcMeshes),
                    createWebGLView(sanitizedCanvas, dstMeshes)
                ];
            } catch (_) {
                disposeViews();
                mode = "canvas2d";
            }
        } else {
            mode = "canvas2d";
        }

        if (mode === "canvas2d") {
            views = [
                createCanvas2DView(sourceCanvas, srcMeshes),
                createCanvas2DView(sanitizedCanvas, dstMeshes)
            ];
        }

        views.forEach((view) => {
            view.controls.addEventListener("change", () => syncFrom(view));
        });
        if (!resizeBound) {
            window.addEventListener("resize", onWindowResize);
            resizeBound = true;
        }
        resizeViews();
        tick();
        return { mode };
    }

    root.ThreeMFPreview = {
        renderPair,
        dispose: disposeViews
    };
})(typeof globalThis !== "undefined" ? globalThis : this);
