---
title: Kubernetes Deployment
description: Run EmailEngine and Redis on Kubernetes as a single replica, with probes, Secrets, a Gateway and Prometheus scraping
sidebar_position: 3
---

# Kubernetes Deployment

These manifests run EmailEngine as a Deployment with one replica, next to a Redis StatefulSet, behind a Gateway.

:::warning[Exactly one replica]
EmailEngine does not scale horizontally. Two pods on the same Redis database both open connections for every account, deliver every webhook twice, and overwrite each other's sync state. Keep `replicas: 1` with the `Recreate` strategy, and do not attach a HorizontalPodAutoscaler. To handle more accounts, give the pod [more resources](#size-the-pod).
:::

You need a cluster with a [Gateway API](https://gateway-api.sigs.k8s.io/) implementation or an Ingress controller, and `kubectl` configured for it.

## 1. Create the Namespace and Secret

```bash
kubectl create namespace emailengine

kubectl create secret generic emailengine-secrets -n emailengine \
  --from-literal=redis-url="redis://redis:6379/8" \
  --from-literal=secret="$(openssl rand -hex 32)"
```

Store a copy of `secret` outside the cluster. The credentials EmailEngine keeps in Redis can only be decrypted with it:

```bash
kubectl get secret emailengine-secrets -n emailengine -o jsonpath='{.data.secret}' | base64 -d
```

## 2. Deploy Redis

Skip this step if you use a managed Redis; put its URL in the Secret instead, and check that it meets the [requirements](/docs/configuration/redis#required-redis-configuration). Save as `redis.yaml`:

```yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: redis
spec:
  serviceName: redis
  replicas: 1
  selector:
    matchLabels:
      app: redis
  template:
    metadata:
      labels:
        app: redis
    spec:
      containers:
      - name: redis
        image: redis:7-alpine
        args: ["redis-server", "--maxmemory-policy", "noeviction", "--save", "900 1", "--save", "300 10", "--save", "60 10000"]
        ports:
        - containerPort: 6379
        volumeMounts:
        - name: redis-data
          mountPath: /data
  volumeClaimTemplates:
  - metadata:
      name: redis-data
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 10Gi
---
apiVersion: v1
kind: Service
metadata:
  name: redis
spec:
  clusterIP: None
  selector:
    app: redis
  ports:
  - port: 6379
```

## 3. Deploy EmailEngine

Save as `emailengine.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: emailengine
  labels:
    app: emailengine
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels:
      app: emailengine
  template:
    metadata:
      labels:
        app: emailengine
    spec:
      containers:
      - name: emailengine
        image: postalsys/emailengine:v2.100.0
        ports:
        - containerPort: 3000
          name: http
        env:
        - name: EENGINE_REDIS
          valueFrom:
            secretKeyRef:
              name: emailengine-secrets
              key: redis-url
        - name: EENGINE_SECRET
          valueFrom:
            secretKeyRef:
              name: emailengine-secrets
              key: secret
        - name: EENGINE_LOG_LEVEL
          value: info
        # The pods of the Gateway, allowed to set X-Forwarded-For.
        # Use the pod network of your cluster
        - name: EENGINE_API_PROXY_ADDRESSES
          value: "10.244.0.0/16"
        resources:
          requests:
            memory: 1Gi
            cpu: 500m
          limits:
            memory: 2Gi
        startupProbe:
          httpGet:
            path: /health/live
            port: http
          periodSeconds: 5
          failureThreshold: 24
        livenessProbe:
          httpGet:
            path: /health/live
            port: http
        readinessProbe:
          httpGet:
            path: /health/ready
            port: http
        securityContext:
          runAsNonRoot: true
          runAsUser: 101
          allowPrivilegeEscalation: false
---
apiVersion: v1
kind: Service
metadata:
  name: emailengine
  labels:
    app: emailengine
spec:
  selector:
    app: emailengine
  ports:
  - name: http
    port: 80
    targetPort: http
```

- **`strategy: Recreate`** stops the old pod before it starts the new one. The default, `RollingUpdate`, runs both for a while
- **The probes** use two different endpoints. `/health/live` only tells that the process answers, so a Redis outage does not restart the pod. `/health/ready` also checks the workers and Redis, and takes the pod out of the Service while one of them is missing. Both exist since v2.86.0; see [Health Check Endpoints](/docs/advanced/monitoring#health-check-endpoints)
- **`runAsUser: 101`** is the unprivileged user of the image. Kubernetes needs the number to verify `runAsNonRoot`

The image already sets `EENGINE_HOST=0.0.0.0` and `EENGINE_API_PROXY=true`. Add other [environment variables](/docs/configuration/environment-variables) to `env` as you need them.

```bash
kubectl apply -n emailengine -f redis.yaml -f emailengine.yaml

kubectl get pods -n emailengine
kubectl logs -n emailengine -f deployment/emailengine
```

To reach the admin interface before the Gateway exists, forward a local port and open `http://localhost:3000`:

```bash
kubectl port-forward -n emailengine service/emailengine 3000:80
```

Set the admin password there first. Until it is set, anyone who can reach the Service gets the admin interface. [After Installation](/docs/installation#after-installation) lists the other steps, and [Provisioning](#provision-the-password-and-license) shows how to put the password and the license in the Secret instead.

## 4. Expose It with a Gateway

Save as `gateway.yaml`, with the `gatewayClassName` of your cluster:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: emailengine
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
spec:
  gatewayClassName: eg
  listeners:
  - name: https
    hostname: emailengine.example.com
    port: 443
    protocol: HTTPS
    tls:
      certificateRefs:
      - name: emailengine-tls
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: emailengine
spec:
  parentRefs:
  - name: emailengine
  hostnames:
  - emailengine.example.com
  rules:
  - backendRefs:
    - name: emailengine
      port: 80
    timeouts:
      # No limit, for the event streams
      request: 0s
```

```bash
kubectl apply -n emailengine -f gateway.yaml
```

The example was tested with [Envoy Gateway](https://gateway.envoyproxy.io/) 1.10. `eg` is the class name its documentation uses. The annotation assumes that [cert-manager](https://cert-manager.io/docs/usage/gateway/) is installed with Gateway API support and an issuer of that name, and creates the Secret `emailengine-tls`. Without cert-manager, remove the annotation and create the Secret yourself.

Then set the **Service URL** under **Configuration** > **General** to `https://emailengine.example.com`.

### What EmailEngine Needs From the Gateway

The same applies to any other implementation, and to an Ingress controller:

- **No limit on the length of a request.** `/v1/changes`, `/admin/changes`, and `/mcp` stream events over a response that stays open. Envoy Gateway ends a request after 15 seconds unless the route says otherwise
- **An idle timeout above 90 seconds**, the interval of the keep-alive on those streams
- **No response buffering** for them
- **Request bodies of 50 MB**, the largest EmailEngine accepts by default (`EENGINE_MAX_BODY_SIZE`)
- **`X-Forwarded-For`** with the client address, from the addresses in `EENGINE_API_PROXY_ADDRESSES`

:::note[ingress-nginx]
Earlier versions of this page used ingress-nginx. It was [retired in March 2026](https://www.kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/) and gets no more security fixes.
:::

## Provision the Password and License

An instance can start with its admin password, an access token, and a license already in place. Create each value as described on the linked pages, and add it to the Secret:

| Variable | Value |
|----------|-------|
| [`EENGINE_PREPARED_PASSWORD`](/docs/configuration/environment-variables#prepared-admin-password) | Hash of the admin password |
| [`EENGINE_PREPARED_TOKEN`](/docs/configuration/prepared-settings/tokens) | Exported access token |
| [`EENGINE_PREPARED_LICENSE`](/docs/configuration/prepared-settings/license) | Encoded license key |
| [`EENGINE_SETTINGS`](/docs/configuration/prepared-settings) | JSON object of settings, such as `{"serviceUrl":"https://emailengine.example.com"}` |

Map them with `secretKeyRef`, like `EENGINE_SECRET` above, or mount the Secret and use the [`_FILE` form](/docs/configuration/environment-variables#loading-values-from-files) of the variable. For a license stored under the key `license`, the pod template gets:

```yaml
    spec:
      containers:
      - name: emailengine
        env:
        - name: EENGINE_PREPARED_LICENSE_FILE
          value: /run/secrets/emailengine/license
        volumeMounts:
        - name: secrets
          mountPath: /run/secrets/emailengine
          readOnly: true
      volumes:
      - name: secrets
        secret:
          secretName: emailengine-secrets
```

## Size the Pod

Memory grows with the number of accounts, and with how much you call the API. As a starting point:

| Accounts | Memory limit | CPU request | `EENGINE_WORKERS` |
|----------|--------------|-------------|-------------------|
| Up to 100 | 2Gi | 500m | 4 (default) |
| 100-1000 | 4Gi | 1 | 4 |
| 1000-5000 | 8Gi | 4 | 8 |

Watch the actual use with `kubectl top pod` and the [Prometheus metrics](/docs/advanced/monitoring#prometheus-metrics), and adjust. The memory limit is what bounds the process; when it is reached, Kubernetes kills the pod and starts it again. [Performance Tuning](/docs/advanced/performance-tuning) explains what uses the memory, and how to split a larger number of accounts over separate instances.

## Update EmailEngine

Change the image tag:

```bash
kubectl set image deployment/emailengine -n emailengine \
  emailengine=postalsys/emailengine:v2.100.0
```

Use a full version. A tag such as `v2` stays the same when a new version comes out, so nothing would be rolled out. The API is unavailable while the pod is replaced.

## Scrape Metrics

With the Prometheus Operator, a ServiceMonitor finds the Service by its label. `/metrics` needs an access token with the `metrics` scope:

```bash
TOKEN=$(kubectl exec -n emailengine deployment/emailengine -- \
  node bin/emailengine.js tokens issue -d "Prometheus" -s "metrics")

kubectl create secret generic emailengine-metrics -n emailengine \
  --from-literal=token="$TOKEN"
```

```yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: emailengine
spec:
  selector:
    matchLabels:
      app: emailengine
  endpoints:
  - port: http
    path: /metrics
    interval: 30s
    authorization:
      credentials:
        name: emailengine-metrics
        key: token
```

## Troubleshooting

```bash
# Events: image pulls, failed probes, missing Secret keys
kubectl describe pod -n emailengine -l app=emailengine

# Output of the container that was restarted
kubectl logs -n emailengine deployment/emailengine --previous
```

| Symptom | Check |
|---------|-------|
| The pod runs but never becomes ready | `kubectl exec -n emailengine deployment/emailengine -- wget -qO- http://127.0.0.1:3000/health/ready`, and the log. The usual cause is a Redis that cannot be reached |
| `Redis` connection errors in the log | The URL in the Secret, and `kubectl exec -n emailengine deployment/emailengine -- nc -zv redis 6379` |
| Restarts with the reason `OOMKilled` | Raise the memory limit; see [Size the Pod](#size-the-pod) |
| The admin interface shows the address of the Gateway instead of the client | `EENGINE_API_PROXY_ADDRESSES` has to contain the address the Gateway connects from |
| The admin interface stops updating, or `/v1/changes` ends after a few seconds | The Gateway limits the length of a request. Set `timeouts.request` to `0s` |

The probes say nothing about individual accounts. An account that cannot sign in shows on the account list and in the `imap_connections` metric.

## See Also

- [Docker Installation](/docs/installation/docker) - Image tags and what the image contains
- [Prepared Settings](/docs/configuration/prepared-settings) - Provisioning settings, tokens, the license, and the password
- [Performance Tuning](/docs/advanced/performance-tuning) - Worker counts, memory, and very large deployments
- [Monitoring](/docs/advanced/monitoring) - Metrics, dashboards, and alerts
- [Security](/docs/deployment/security) - What else to lock down
